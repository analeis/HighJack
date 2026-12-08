# Backend Architecture

> Status: v0.3.1 Board Loop. The HTTP surface, realtime transport,
> configuration, logging, persistence, and the authoritative match runtime
> exist and are tested. Private multiplayer matches are playable end to end.
> Account authentication is still not implemented.

## Shape

A **modular monolith** in Go 1.26, rooted at `server/`:

```
server/
├── cmd/highjack/          binary: wiring + lifecycle (main.go)
└── internal/
    ├── api/               HTTP endpoints + middleware chain
    ├── config/            environment loading + validation
    ├── logging/           structured slog setup
    ├── protocol/          Go mirror of @highjack/protocol (wire contract)
    ├── game/              authoritative engine boundary (see GAME_ENGINE.md)
    ├── match/             live match runtime: dispatch, broadcast, sessions
    │                      (match.go) · registry and capacity (registry.go)
    │                      · per-session rate limiter (ratelimiter.go)
    ├── realtime/          WebSocket transport + session/token binding
    ├── persistence/       SQLite store + SQL migration runner
    └── version/           build metadata (ldflags-injected)
```

Dependencies flow one way: `cmd → api → {realtime, game, …} → stdlib`.
The `game` package imports nothing internal; `protocol` imports nothing
internal.

## HTTP surface

| Route                        | Purpose                                                                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                | Liveness — process is up. Never inspects dependencies.                                                                                          |
| `GET /ready`                 | Readiness — 200 when all configured dependencies pass their checks, 503 with a stable reason code otherwise. Internal error detail never leaks. |
| `GET /version`               | Build info: name, version, commit, Go version, protocol/schema versions.                                                                        |
| `POST /matches`              | Create a private match. Optional config is validated; the caller never supplies a seed. Returns id + player token.                              |
| `POST /matches/{id}/players` | Claim a seat. Returns the player id and a reconnect token (shown exactly once).                                                                 |
| `GET /matches/{id}`          | Authoritative snapshot for a match (lobby join screen and resync).                                                                              |
| `GET /ws`                    | WebSocket seam (below).                                                                                                                         |

### Middleware chain (in order)

```
recoverPanics → withRequestID → securityHeaders → accessLog → router
```

- **recoverPanics**: panics become 500s; stack traces stay in logs.
- **withRequestID**: mints a random id (or honors a sane caller-supplied
  `X-Request-Id`, rejecting injection attempts), attaches it to the request
  context logger and echoes the header.
- **securityHeaders**: `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Cache-Control: no-store`.
- **accessLog**: one structured JSON line per request.

### Server timeouts & lifecycle

`ReadHeaderTimeout` 5s · `ReadTimeout` 15s · `WriteTimeout` 15s ·
`IdleTimeout` 120s. The WebSocket handler clears per-connection deadlines
via `http.NewResponseController` so long-lived streams survive.
On SIGINT/SIGTERM the server drains within `ShutdownTimeout` (10s) and
exits non-zero only on real failures.

## Configuration

Environment-driven (`HIGHJACK_ENV`, `HIGHJACK_ADDR`,
`HIGHJACK_DATABASE_PATH`, `HIGHJACK_LOG_LEVEL`), loaded once at startup into
an immutable struct that main wires explicitly into components. No global
mutable state, no hidden reads. Invalid configuration refuses to boot.

## Realtime seam

```
WebSocket → Connection → Message Decoder → match runtime → Engine → broadcast
```

1. Client must send `hello` first; anything else gets
   `error{code:"malformed_message"}`.
2. Wrong protocol major version → `unsupported_version`.
3. `ping` → `pong{nonce}`.
4. `hello` with `matchId` + `token` binds the connection to a player;
   with `resumeFromTick` it also replays retained events. The shipped
   client does not yet send a cursor (audit CLT-9), so catch-up is
   currently only reachable by a client that supplies one.

The actor for an action is always the connection binding. The decoder
lives in `internal/protocol` and is fixture-tested against
`packages/protocol/fixtures/messages/`. Integration tests drive two real
WebSocket clients through a real match.

## Match runtime (v0.2)

`internal/match` owns live matches. The engine stays pure; this package
serializes access around it.

```
Match ── engine (pure)     Apply(state, actor, action)
      ── mutex             one transition at a time per match
      ── state             authoritative GameState
      ── history ring      1024 events, drives catch-up
      ── sessions          session ↔ player bindings
```

- **Registry** holds matches by id. Creation mints an unguessable
  `m_`-prefixed id and a 256-bit root seed.
- **Dispatch order** is fixed: validate session → validate envelope →
  resolve actor → validate sequence → serialize → `Engine.Apply` → persist
  → publish events → ack. Nothing is broadcast that is not durable.
- **Locking**: the per-match mutex is released before any network write, so
  one slow client cannot stall the match. It _is_ still held across the
  database commit. That is a known limitation, tracked as PRS-3 and **not**
  fixed: it is correct for a single instance and bounded at 5s, and fixing it
  properly needs per-match single-flight, which is a design change rather than
  a patch. See `docs/audit/V0_2_5_PATCHWORK.md`.
- **Broadcast failure** never blocks the game loop: a dead sink is
  dropped, and the client reconnects via snapshot. A repeated action sequence
  is answered with the ack only, never re-published, so a retry cannot
  double-apply an economic change on a peer.
- **Restart policy**: leftover matches are moved to `interrupted` at boot.
  Migrations are applied at boot, and readiness checks the schema as well as
  connectivity, so a server cannot report itself ready against a database it
  cannot write to. v0.2 does not restore live matches across process restarts;
  see [GAME_DESIGN.md](../game/GAME_DESIGN.md).
- **Bounded resources**: the live-match registry is bounded at 512 matches and
  **swept** — a match with no connected client that has not changed for
  `HIGHJACK_MATCH_IDLE_TTL` (default 1h) is evicted every minute. A match with
  a connected client is never evicted, so a slow game is never reclaimed out
  from under its players. The per-session rate limiter is bounded and swept
  too.

  Both bounds were added together because either alone was insufficient. The
  bound alone turned into a denial of service: `POST /matches` is
  unauthenticated and unrated, so a caller could fill the registry and keep it
  full, and since nothing was ever removed the refusal was permanent for the
  life of the process. The sweep alone would have left the registry
  unbounded in principle. Together, an unauthenticated caller can neither grow
  process memory without limit nor make the lobby stop working.

- **The lobby is rate-limited per client address**: `POST /matches` and
  `POST /matches/{id}/players` share a sliding-window budget of
  `HIGHJACK_LOBBY_RATE_LIMIT` requests per `HIGHJACK_LOBBY_RATE_WINDOW`
  (default 60 per minute). The WebSocket transport already rate-limited
  actions; the HTTP surface did not, and it is the only surface that creates
  durable state without a credential. The key is the remote address, so a
  deployment behind a proxy sees the proxy's address for every client: the
  limit is then stricter than intended, never looser.
- **No persistence is a real state**: `NewRegistry` normalises a nil store to a
  nil interface. A typed nil pointer in an interface is not nil, so the guards
  would pass and the runtime would call a method on a nil receiver — which made
  match creation fail outright when the server ran without a database.

## CORS and origins (v0.2)

The lobby and the WebSocket share one explicit allow-list,
`HIGHJACK_ALLOWED_ORIGINS` (comma-separated `scheme://host`; empty means
same-origin only). Configured origins are echoed exactly with
`Vary: Origin`; preflight is answered `204`. The WebSocket handshake
applies the same list.

Outside production, development mode relaxes both: the WebSocket handshake
accepts any origin, and the HTTP lobby echoes any origin back. The two used to
disagree — the socket was relaxed and the lobby was not — so a developer
running the game client against a local server without
`HIGHJACK_ALLOWED_ORIGINS` got a bare CORS failure from the lobby while the
socket connected happily. The origin is still echoed exactly, never `*`, so a
development response is never usable with credentials attached. This replaced the previous wildcard origin, so a
browser on an unlisted origin can call neither the lobby nor the socket.

## Observability

Structured JSON logs on stdout with stable fields: `time`, `level`,
`msg`, `service`, `version`, plus `requestId` on request-scoped lines.
Stdout remains the durable stream.

The process also keeps a bounded, in-memory diagnostics view for debugging
a live table: an instance-scoped metrics registry (`server/internal/metrics`)
and a ring of the most recent log records (`server/internal/diag`). They are
rendered by an embedded HTML console at `/_diag/`, available only when
`HIGHJACK_DIAGNOSTICS_TOKEN` is set and guarded by HTTP Basic auth. The
console has Overview, Matches and Logs tabs plus JSON endpoints; nothing is
persisted and no external observability stack is deployed by design. More
telemetry (lobby/socket/match detail) attaches at the same boundaries as the
existing request instrumentation. The API's CORS behavior is an explicit
allow-list (see **CORS and origins**), not an open policy.

## Authentication boundary

**Accounts are not implemented** and nothing fakes them. What v0.2 does
have is per-match identity:

- Claiming a seat mints a 256-bit reconnect token, returned exactly once.
- Only its sha256 is stored, so a database leak does not yield usable
  tokens. Tokens are never logged.
- A token authenticates **within one match only**, enforced by the
  in-memory binding table and covered by an integration test. The durable
  `game_players.token_hash` column and its unique index are written but not
  read at runtime (audit A-7).
- Connection → player binding happens at `hello`; after that the server
  ignores any client-supplied identity entirely.

The one deliberate gap: a token is a bearer credential. Brute-forcing is
impractical (a 256-bit space) and the lobby is rate-limited per client
address, but the token itself is not revocable and has no expiry. A real auth
package would own seat creation, which is a clean seam: the lobby API already
mints every token in one place.

## Persistence

See migrations in `server/migrations/` and the runner in
`internal/persistence`. Details and developer workflow:
[SETUP.md](../development/SETUP.md).
