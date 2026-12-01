# HighJack v0.2.x Post-Review Patchwork

Status: **historical record** — every finding was disposed of through v0.2.14.

The findings register is the table below, expanded from the register in
`V0_2_1_AUDIT.md`. This document tracks how each finding was dispositioned, so
an external reviewer can see what was fixed, what was deferred, and why —
without reading the diffs.

## Rules for this cycle

1. **Demonstrated correctness defects first.** A finding is worked only when it
   has been reproduced, not merely reasoned about.
2. **Every fix carries a regression test** that fails without it. A test that
   cannot fail is not evidence.
3. **Every release is certified.** 18 gates, no skipped gates, report naming the
   certified tree.
4. **No oversized refactors.** The register is worked in small releases, and
   architectural questions are not answered by a patch.

## Explicitly out of scope for patchwork

Two findings from the register are **deployment and concurrency decisions**, not
defects. They are recorded, not refactored:

- **RSK-1 — multi-instance correctness.** `MarkInterrupted` has no instance or
  lease scoping, so a second instance sharing one database would mark the first
  instance's live matches interrupted. Whether HighJack may ever run more than
  one instance against one database is a deployment question the repository
  cannot answer, and guessing would be worse than documenting it. It stayed
  open as the largest known risk until v0.2.25, when the deployment topology was
  decided: **one backend instance per deployment, permanently** (see the
  v0.2.25 section). Under that topology the global boot sweep is correct and
  the risk is accepted, not fixed.
- **PRS-3 — the match mutex is held across the database commit.** Correct for a
  single instance, bounded at 5 s, and documented in `docs/architecture/BACKEND.md`.
  Fixing it properly needs per-match single-flight, which is a design change.

## Register

| ID    | Finding                                                              | Severity        | Disposition                     |
| ----- | -------------------------------------------------------------------- | --------------- | ------------------------------- |
| CRT-1 | Retention window split a transition                                  | HIGH            | **Fixed in v0.2.5**             |
| CRT-2 | A full registry reported as 500                                      | HIGH            | **Fixed in v0.2.5**             |
| CRT-3 | A chunked request's config was ignored                               | LOW             | **Fixed in v0.2.5**             |
| TST-1 | Two tests failed at random                                           | HIGH (evidence) | **Fixed in v0.2.5**             |
| CAP-1 | The registry never evicts; the lobby is unrated                      | HIGH            | **Fixed in v0.2.6**             |
| TRC-1 | No build path produces an identifiable binary                        | MEDIUM          | **Fixed in v0.2.7**             |
| TRC-2 | README, manifests and client UI name the wrong version               | MEDIUM          | **Fixed in v0.2.7**             |
| PRO-1 | The TS protocol requires a `seed` the server strips                  | MEDIUM          | **Fixed in v0.2.8**             |
| PRO-2 | Parity tests compare vocabulary, not field shapes                    | MEDIUM          | **Fixed in v0.2.8**             |
| TOK-1 | The stored seat is never cleared and is not per-match                | MEDIUM          | **Fixed in v0.2.9**             |
| CER-1 | The ESLint gate needs an unprovisioned root install                  | MEDIUM          | **Fixed in v0.2.9**             |
| CER-2 | `scripts/` is type-checked but never linted                          | LOW             | **Fixed in v0.2.9**             |
| LOW-1 | `Broadcast`'s `exceptSeq` is unused                                  | LOW             | **Fixed in v0.2.9**             |
| LOW-2 | Dead block in `Bind`                                                 | LOW             | **Fixed in v0.2.9**             |
| LOW-3 | The `config` package has no tests                                    | LOW             | **Fixed in v0.2.9**             |
| LOW-4 | The migration runner ignores a late-added lower version              | LOW             | **Fixed in v0.2.9**             |
| LOW-5 | The `repository` CI job installs 518 packages to run two scripts     | LOW             | **Fixed in v0.2.9**             |
| MOD-1 | The website was never linted: ESLint skipped every `.astro` file     | HIGH            | **Fixed in v0.2.10**            |
| MOD-2 | The history trim allocated ~11 KB per accepted action                | MEDIUM          | **Fixed in v0.2.10**            |
| MOD-3 | The game client was one 926-line file                                | LOW             | **Fixed in v0.2.10**            |
| MOD-4 | The match runtime was one 1029-line file                             | LOW             | **Fixed in v0.2.10**            |
| MOD-5 | The Solid `ref` idiom was inconsistent across four sites             | LOW             | **Fixed in v0.2.10**            |
| MOD-6 | Dev mode relaxed the socket origin check but not the HTTP CORS check | MEDIUM          | **Fixed in v0.2.10**            |
| MOD-7 | Dead exported surface: `Match.Resume`, `Store.SavePlayer`            | LOW             | **Fixed in v0.2.10**            |
| RSK-1 | Multi-instance correctness                                           | —               | **Accepted — single instance**  |
| PRS-3 | The match mutex is held across the commit                            | —               | **Open — concurrency decision** |

## v0.2.5 — correctness (shipped)

The first two demonstrated correctness defects in the register, plus the
test-quality defects the review surfaced indirectly, plus the dependency
advisories that were blocking every release.

### What was actually wrong

**The retention window split transitions.** `commitLocked` — the path every roll,
purchase and turn change takes — trimmed the retained event history by raw event
count, while the join path trimmed on tick boundaries and documented at length
why counting is wrong. One transition emits several events that share a tick,
and the tick is the transition's identity on the wire, so a count-based cut
retains the _tail_ of a transition. `Since` then serves that tail as a complete
catch-up, and a client applies a purchase without its payment, or a turn advance
without the roll that caused it.

The cut lands mid-group only sometimes, so the defect was intermittent. Neither
path had a test: the correct behaviour was asserted only in a comment, on the
path that was already correct.

**A full registry reported as a server fault.** `POST /matches` mapped
`ErrRegistryFull` to 500. It is a capacity condition — the process is working
correctly and declining more work — and reporting it as a fault told an operator
reading the logs that the server was broken.

**A chunked request's config was silently ignored.** The body was read only when
the request declared a `ContentLength`. A chunked request declares none, so every
streaming client received the default board while the response reported success.

### The finding that was not in the register

Two tests asserted things that are false for some random values:

- `TestAckSnapshotCarriesViewerLegalActions` asserted that a roll is never
  offered again. That is untrue when the dice are a double — a double grants an
  extra roll, and a double happens on one roll in six.
- `TestTokenLookupIsExactAndRejectsMutations` "mutated" a random hash by
  replacing its first character with a fixed `"0"`, which is not a mutation at
  all when the hash already begins with `"0"`. Roughly one hash in sixteen.

Together these made **about one certification run in five fail spuriously**. A
gate that fails at random undermines every green result it has produced,
including the ones that happened to be correct — and it means the review's own
"the certification discipline is sound" claim needed qualifying.

Both are now asserted as the invariants they actually are, and the whole Go
suite passes ten consecutive runs.

### Also in this release

`bun audit` failed with 30 advisories in 9 transitive packages, all published
since the previous certification. `bun audit fix` cleared 28 by upgrading within
their existing ranges; the last two are `seroval`, whose critical advisory is
only fixed outside the range `solid-js` declares, so `seroval` joins the
repository's existing `overrides` block.

## v0.2.6 — capacity (shipped)

The substantive half of the registry finding. v0.2.5 made the _refusal_ honest;
this makes the condition unreachable in the first place.

### The problem

`POST /matches` is unauthenticated and unrated, and the registry had a bound but
**no eviction**. So a caller could fill it to 512 matches and keep it full:
every later request was refused, and because nothing was ever removed, the
refusal was permanent for the life of the process. The bound was not a safety
limit; it was a denial of service any script could trigger.

The backend notes claimed the registry was "bounded and swept". It was bounded.
It was never swept. The notes also claimed the match mutex being held across the
database commit was "fixed in v0.2.2" — it was not, and it is still not.

### The fix

Two bounds, because either alone was insufficient.

- **Sweep.** A match with no connected client that has not changed for
  `HIGHJACK_MATCH_IDLE_TTL` (default 1h) is evicted every minute. A match with
  a connected client is **never** evicted, however long it sits, so a slow game
  is never reclaimed out from under its players. The TTL measures _inactivity_,
  not age: an action refreshes it.
- **Rate limit.** `POST /matches` and `POST /matches/{id}/players` share a
  sliding-window budget of `HIGHJACK_LOBBY_RATE_LIMIT` requests per
  `HIGHJACK_LOBBY_RATE_WINDOW` (default 60 per minute), keyed by remote
  address. The WebSocket transport already rate-limited actions; the HTTP
  surface did not.

The sweep alone would have left the registry unbounded in principle, and the
bound alone is what made the exhaustion permanent. Together, an unauthenticated
caller can neither grow process memory without limit nor make the lobby stop
working.

### A deliberate limitation

The rate-limit key is the remote address. A deployment behind a proxy sees the
proxy's address for every client, so the limit applies to the proxy as a whole.
That is stricter than intended, never looser, and safe by default. Trusted-proxy
handling would need a separate, explicit configuration and is not introduced
here.

### Also in this release

The `config` package had no tests at all — the one place where a typo in an
environment variable turns into a server that behaves differently from the one
the operator intended. The capacity knobs are now covered.

## v0.2.7 — traceability (shipped)

A reader of this repository, a reader of the running server, and the person
holding a deployed container all had different ideas of which release they were
looking at.

### What was actually wrong

- Every workspace manifest said `0.1.0`.
- The game client's badge said `v0.2.0` — two releases stale.
- The tags were at `v0.2.4`.
- The README described the project as a foundation "not yet the full game".
- The server binary reported `dev` and `unknown` from `/version`, because
  `version.Version` and `version.Commit` default to those and **no build path
  in the repository ever overrode them**. The Dockerfile accepted the metadata
  as build arguments; nothing ever passed them. The endpoint was well designed
  and could never identify anything.

### The fix

`VERSION` at the repository root is now the single source of truth, and
everything that states a version reads it:

| Consumer                     | How it gets the version                                     |
| ---------------------------- | ----------------------------------------------------------- |
| The five workspace manifests | `repo sanity` fails if they disagree with `VERSION`         |
| The game client's badge      | injected at build time by Vite's `define`                   |
| The server binary            | `-ldflags` in `scripts/build-server.sh`                     |
| The container image          | `--build-arg VERSION` / `COMMIT`, now actually passed by CI |
| The release tag              | `git tag -a "v$(cat VERSION)"` — derived, not typed         |

The checks are mechanical, not conventional. `repo sanity` fails when the
manifests, the client, or the version disagree, and when the nearest reachable
tag is _ahead_ of `VERSION` — the case that means the version was rolled back
below a release that already exists. Each was verified by breaking it.

The browser-test server is now built by the repository's own build script rather
than by `go run`, so the server the tests exercise is the server the release
ships, version and commit included. `go run` left both unset.

### The client's badge is now visible everywhere

It was `hidden sm:inline`, so a phone player — the audience the mobile work in
v0.2.4 was for — could not see which build they were on at all. It is now
visible on every viewport, shortened on narrow ones.

### Regression tests

Two browser-level tests, both of which fail when the fix is reverted:

- the client's badge matches `VERSION`;
- the server's `/version` reports `VERSION` and a real commit.

## v0.2.8 — protocol correctness (shipped)

The two halves of the protocol finding, plus a third divergence the new check
found on its first run.

### What was actually wrong

**The contract required a field the server removes.** `packages/protocol`
declared `GameStartedEvent.seed` as required, and `isGameEvent` therefore
rejected every `game_started` event the server sent. The server removes the
seed deliberately: it derives every future roll from it, so publishing it would
let any participant predict the rest of the match.

The client did not notice, because it never validates events — it casts them.
The defect was in the _exported contract_, which is what a second
implementation, a generated client, or an external reviewer would read.

**The contract omitted a field the server sends.** `player_bankrupt` carries
`releasedSpaces`, the board spaces that reverted to the bank. Without it the
bank absorbs property value with no event naming it, so the log cannot explain
the post-state and a replay cannot reconstruct ownership. The contract never
described it.

**The client inferred what the event states.** On bankruptcy the client
reverted every space the player owned rather than the ones the event names.
The two agree today, and the new field makes the distinction checkable.

### The fix

- The contract no longer declares a seed, and no longer requires one.
- The contract now describes `releasedSpaces`, and the client uses it.
- The shared `game_started` fixture no longer claims a field the wire lacks.

### Field-level parity

The existing parity suite compares _names_ — event types, error codes, phases,
action types. It could not see either divergence above, because both are about
the _shape_ of an event rather than its name.

A new suite compares the shape of every event as it appears on the wire against
the contract, with two rules:

- every field the server puts on the wire must be described by the contract;
- every field the contract _requires_ must be one the server sends.

It encodes a **fully populated** sample of each event with the production
encoder, so the encoder's removals and `omitempty` are accounted for by
construction rather than by a special case. The first version of this test used
zero-valued samples and reported a divergence that was not one — an
`omitempty` field is invisible in a zero value. That is recorded here because
it is the kind of mistake a field-level test invites, and the fix is to make
the sample carry the field rather than to relax the assertion.

The TypeScript contract also carries a compile-time assertion that it does not
declare a seed. If that field is ever added back, the build fails on the line
that caused it, rather than on a runtime assertion somewhere else.

### Regression tests

- `TestEventFieldsMatchTypeScript` — the wire shape against the contract.
- `TestGameStartedCarriesNoSeed` — the security property, named as such.
- `TestTypeScriptDoesNotRequireTheSeed` — the contract half.
- `isGameEvent` accepts the event the server actually sends, and still accepts
  a stray seed from an older peer.
- The client reverts exactly the spaces a bankruptcy event names.

## v0.2.9 — lifecycle and hygiene (shipped)

The last of the register: the seat lifecycle, the certification pipeline's own
quality, and the small defects.

### The seat lifecycle

The reconnect token is a bearer credential. The server keeps only its digest;
the client keeps the secret. It never expires and is never revoked. How the
client stores it is therefore a security question, and the answer was:

- one global key, so joining a second table discarded the first seat;
- a `forgetSeat` function that existed and was called from nowhere, so the
  token stayed in local storage for the life of the browser;
- a reload that always returned the player to whichever table was joined last,
  including one that had already ended.

Seats are now stored per match, capped at eight, and released when the match
ends, when the player leaves, and when the server says the match or the token
is gone. That last case is the one that mattered most: a seat the server has
rejected was retried on every reload, forever, because nothing ever forgot it.

### The pipeline naming its own problems

The lint gate failed with `ERR_MODULE_NOT_FOUND` from inside ESLint when the
root dependencies were not installed — a diagnostic that points at ESLint
rather than at the missing install. It now says which one it is.

`scripts/` is linted. It holds the certification pipeline — the thing that
produces the evidence for every other claim — and it was type-checked but never
linted. Adding the coverage found an unused import on its first run.

The repository CI job no longer installs five hundred packages to run two
scripts that import nothing but the standard library.

### The smaller ones

- A migration added late with a version below one already applied is now
  **refused**. The runner compared against the highest applied version, so it
  could not tell "already run" from "will never run" — and the second leaves
  the schema behind the code, with the server starting happily against a
  database it cannot write to. The runner now keeps the _set_ of applied
  versions.
- The `config` package has tests for the first time, including the security-
  relevant default that the environment is `development` unless it is set
  otherwise.
- `Broadcast` no longer takes a parameter it never used; `Bind` no longer
  contains a dead block.

## v0.2.10 — dependencies and modernisation (shipped)

A dependency update and a modernisation release. No gameplay change, no
protocol change, no API change.

### The toolchain

The question this release had to answer was whether ESLint and Prettier were
carrying their weight. The answer was no, and the evidence was:

|                          | ESLint + Prettier | oxlint + oxfmt             |
| ------------------------ | ----------------- | -------------------------- |
| Transitive packages      | 72                | 7                          |
| `.astro` linting         | never             | correct                    |
| Needs the TypeScript API | yes               | no                         |
| Reformat on adopting     | —                 | 2 of 48 files              |
| Config migration         | —                 | `oxfmt --migrate=prettier` |

**The decisive finding was not a performance number.** The ESLint configuration
matched only `**/*.{ts,tsx,mts}`, so ESLint reported every `.astro` file as
_"ignored because no matching configuration was supplied"_. The website — the
changelog, the game page, every component — was formatted by Prettier and
**never linted at all**. That is the gap this release closes.

Biome was evaluated and rejected: it handles `.astro` too, but its frontmatter
support produced twelve false positives on imports used only in a template, and
its formatter differed from Prettier's on seven files rather than two.

### TypeScript

TypeScript 7.0 ships no programmatic API until 7.1. `typescript-eslint` refuses
to load against it, and Astro's language server refuses it too — between them
they broke two of the seventeen gates.

The resolution does not need TypeScript 7 as a package at all:

- `bun check` is Bun's own typechecker. It reads the same tsconfig, reports
  the same error codes, needs no TypeScript package, and is about eighteen
  times faster. It was cross-validated against `tsc` on a strict-flag fixture
  and on the whole repository, and it works with `node_modules` deleted.
- `typescript` remains, aliased to `npm:@typescript/typescript6`, for exactly
  two things: `astro check`, which needs an API, and `tsc6` as the reference
  typechecker.
- **Both typecheckers must be clean.** A single typechecker is a single point
  of failure, and the two are independent implementations, so their agreement
  is the evidence that the fast one is equivalent here.

### The code

- **The history trim no longer allocates.** It copied the whole window into a
  fresh slice on every accepted action — about eleven kilobytes of garbage per
  action, on the path every player action takes. Copying the retained events
  down in place instead makes the trim about fifteen times faster and removes
  the allocation entirely. The retention window is still exactly 1024 events;
  only the allocation changed. Measured with a benchmark that is now part of the
  suite.
- **`apps/game/src/App.tsx` is now seven focused modules** in
  `apps/game/src/components/`, matching the convention `apps/web` already
  used. The server URL and the shared labels moved to modules of their own.
- **`server/internal/match/match.go` is now three files**: the runtime, the
  registry, and the rate limiter.
- **The Solid `ref` idiom is uniform.** Three sites used `ref={x}` while the
  fourth used `ref={(el) => (x = el)}`. Solid's compiler rewrites the first
  form into an assignment, so both work — but the linter cannot see it, and the
  implicit form is a trap for anyone who does not know the transform exists.
- **The CORS check matches the socket's.** Development mode relaxed the
  WebSocket origin check but not the HTTP one, so a developer running the game
  client against a local server without `HIGHJACK_ALLOWED_ORIGINS` got a bare
  CORS failure from the lobby while the socket connected happily.
- **Dead surface removed.** `Match.Resume` existed and was covered by the tests
  while production only ever called `ResumeFor`; the tests now cover the path
  that runs. `SavePlayer` was on the runtime's `Store` interface and called by
  nothing.

### A note on what was _not_ changed

The configuration validation is implemented twice — about 830 lines of Go and
340 of TypeScript — and that is deliberate rather than drift: the website
validates a configuration in the browser as the player edits it, and the server
validates it again as the authority. The two are covered by shared fixtures
that assert the same issue paths and the same issue kinds on both sides, so
leave it alone.

The Go and TypeScript codebases were already modern — no `interface{}`, no
classic `for i := 0; i < n; i++` loops, no legacy array patterns — and the
dependency graph was already minimal. There was nothing to fix there, and
saying so is more useful than inventing work.

## v0.2.11 — hygiene (shipped)

A dependency and hygiene release. No gameplay change, no protocol change, no
API change.

### The finding that mattered most: the release gate could not run in CI

`v0.2.10` was certified locally and **failed in CI**. The Frontend job's
Typecheck step died because CI pinned Bun 1.3.14, and `bun check` — the command
the typecheck gate runs — was added in Bun **1.4.3**.

The local certification said `CERTIFIED` and CI said red, on the same commit,
for the same gate. That is the same class of failure as the v0.2.1 stale-server
defect: a green local run that proved nothing about the release, because the
local machine and the release machine were running different tools.

Three things had to be true for it to happen, and all three are now closed:

- `packageManager` named `bun@1.3.14` — a Corepack pin for a runtime Corepack
  does not manage, naming a version that cannot run the project's own gate.
- CI pinned the same version independently.
- Nothing compared the pinned version against what the gates actually need.

The requirement is now stated once, in `engines.bun`, and `repo sanity` fails if
the workflow pins anything below it, if `engines.bun` is lowered, or if a
`packageManager` pin is added back. Each was verified by breaking it.

CI installs the newest Bun rather than a pin, so a regression in the newest
release surfaces immediately instead of at the next pin bump.

### The commands

The root scripts were doing the work of the workspace scripts by hand: a bash
`for` loop with `cd` into three directories, running `bunx vitest` where the
workspaces already had a `test` script. They now use `bun run --filter`, which
is the modern form, is not a shell loop, and picks up a new workspace without
editing the root.

| Script                                                     | What it does                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| `test`                                                     | every workspace's unit tests, then the Go suite with `-race`           |
| `test:go`                                                  | `go test -count=1 -race ./server/...` — the same assurance as the gate |
| `typecheck`                                                | `bun check`, the reference compiler, and `astro check` — all three     |
| `typecheck:ts` / `typecheck:reference` / `typecheck:astro` | each one on its own                                                    |
| `format` / `format:check`                                  | `oxfmt` in place, and `oxfmt --check`                                  |
| `lint`                                                     | `oxlint` and `go vet`                                                  |

The old `test` script ran `go test ./...` with no race detector and no
`-count=1`, so a local run was _weaker_ than the gate it was supposed to
preview. It is now the same.

The website's `test` script ran Vitest over no test files. It now has a
configuration that excludes `e2e/` — without it, `vitest run` collected the
Playwright specs and tried to execute them as unit tests, so a root `test` that
included the website reported a failure that had nothing to do with the code.

### Dependencies

- **`packageManager` removed.** It named a version that cannot run the gates.
- **`engines.bun: ">=1.4.3"` added** — the minimum, stated where the tools read
  it.
- **Two `overrides` removed as no-ops.** `js-yaml` and `seroval` were pinned
  for constraints that no longer exist: `seroval` was only needed because
  solid-js 1.9.15 asked for `~1.5.4`, and 1.9.17 asks for `~1.6.8`. The
  security floor those overrides provided is now held by the `audit:deps` gate,
  which is one mechanism rather than two.
- **`playwright-core` kept, as a range.** It is a no-op today, but it encodes a
  real invariant: `@playwright/test` and `@axe-core/playwright` must resolve
  the _same_ core, or the e2e suite has two incompatible `Page` types. A caret
  range enforces one version and still floats.
- **Workspace dependencies bumped**: pixi.js, solid-js, vitest, `@astrojs/solid-js`,
  `@astrojs/check`, `@axe-core/playwright`, `@playwright/test`, `@testing-library/user-event`,
  and jsdom across a major (26 → 30).

### Go

`go mod tidy -diff` was already empty and `go mod verify` already passed, so the
graph was already minimal — two direct requirements and five indirect, all at
their latest. Two things changed:

- The `go` directive was `1.26.8`, which is the patch of whoever last ran
  `tidy`, not a requirement the code has. It is now `1.26.0` — the minor
  version, which is what the directive is for.
- `go.sum` is unchanged: 28 lines for 17 modules, every module verified.

### The symlinks

The question worth answering plainly: **the symlinks are Bun's, not Go's.**
`go.mod` produces none — the Go module cache has zero symlinks in it. The 1190
symlinks in the tree are Bun's isolated install layout: `node_modules/<pkg>`
points into a content-addressed store at `node_modules/.bun/<pkg>@<version>+<hash>/`,
and `node_modules/.bin/*` point at the package binaries.

They are correct: **zero broken**, every one resolving to the exact version
the lockfile pins, every binary executable, and none of them tracked by git.
That layout is the point — it is how Bun stores one copy of each version and
links it, instead of npm's duplicated nested installs. The tree went from
seventy-odd transitive packages to seven partly because of it.

One real trap did surface: removing a direct dependency can leave a stale root
symlink behind, and the next install does not necessarily clear it. The gates
catch it, because they test for the tool's directory and a broken symlink
fails that test with a message that names the cause.

### Everything else

- A background dev-server helper was unreferenced — the Playwright harness had
  stopped using it when it moved to the release build script. Removed.
- The Frontend CI job now sets up Go. Its browser gate builds and runs the
  real server, so it was depending on whatever Go the runner image happened to
  ship.
- The test database's teardown is its own step with `if: always()`. It used to
  be the last line of the test step, so a failing test left the container
  running.
- CI actions moved to their current majors: `setup-go@v7`, `setup-node@v7`,
  `upload-artifact@v7`.
- PostgreSQL 17 → 18 in the compose file, and Alpine 3.20 → 3.23 in the image.
  The database behaviour is proven: the whole persistence suite has run against
  PostgreSQL 18.6 throughout this cycle. The image could not be built here —
  Docker is not available in this environment — so CI is its first test.
- Five architecture and design documents still declared _"Status: v0.1.0
  Foundation"_ four releases after the board loop became playable. Corrected.
- The deployment README described a Redis deployment, a `v0.1` website with no
  server integration, and a build command that scraped the version out of
  `package.json` with `grep`. It now points at the `VERSION` file, states the
  one-instance constraint and why, and says plainly that
  `HIGHJACK_ALLOWED_ORIGINS` is not optional in production.

## v0.2.12 — hygiene, trimming, and correctness-first optimisation

A dependency and hygiene release. No gameplay change, no protocol change, no
API change.

### The protocol document described a protocol the server stopped speaking

`docs/protocol/OVERVIEW.md` documented the server→client frames as `welcome`,
`pong`, `event`, `error`. The server sends seven: those, plus `ack`,
`snapshot`, `catchup` and `transition`. It also presented the bare `event` frame
as current, when the server has sent a batched `transition` since v0.2.2, and
showed `"protocolVersion": "1.0.0"` where the real value is `1.2.0`.

Nothing caught it, because prose is not checked. It is now: a repository check
reads the frame list out of the shared TypeScript contract — which the Go
parity suite already holds to the Go implementation — and holds the document to
it. A frame cannot reach the wire without being documented.

The legacy `event` frame was _not_ removed. It looks like dead code, but the
client deliberately tolerates it, the protocol's major version is still 1, and
the shared fixture tests it. The right fix was to document it accurately.

### The idle clock was wrong, and expensive

The clock the eviction sweep reads was stamped on every action. Two problems.

**It was wrong.** A player who connected, sat still for an hour and then
disconnected had a clock that still read from their last move, so the sweep
reclaimed the table on the very next pass. The one moment they were not there
was enough to lose it. The clock now starts when the _last connected client
leaves_, which is what the sweep is actually asking — how long has this table
been unattended.

**It was expensive.** After the v0.2.10 trim fix, a clock read was 100% of the
remaining cost of the commit path. Removing it from the action path and putting
it where the clock actually starts took the commit path from 76 ns/op to
41 ns/op.

### The active-player list was built eight times per action

`GameState.ActivePlayers()` allocated from a nil slice (so it reallocated
log2(n) times on the way) and then sorted. It is called eight times on the
action path, twice in a row on the same state, and two callers wanted only a
_count_ and paid for the whole list to get it. It now preallocates, and there is
a `ActivePlayerCount()` for the callers that only want a number.

### The ring buffer, measured and deferred

The remaining cost in the trim is a copy of the retained window: 1024 events,
24 KB, about 204 ns each time it runs, which is roughly once every three
actions. A ring buffer would make it O(1) amortised and remove it entirely —
about 3% of the action path.

It was not done, because the trim is the code with the subtlest invariant in
the package (the tick-boundary rule fixed in v0.2.5), and 3% is not worth
touching it for. The measurement is recorded here so a future release can pick
it up with a number rather than a hunch.

### Dead surface

Nine exports that nothing used, and a component:

| Removed                           | Where                                                                                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isActionType`, `isEventType`     | `packages/protocol` — the aggregate validators switch on the type, so these were never called                                                        |
| `isMoney`, `isPlayerId`, `GameId` | `packages/protocol`                                                                                                                                  |
| `isValidWager`                    | `packages/protocol` — a validator for an action type that does not exist, whose comment claimed a test used it                                       |
| `VERSION_INFO`                    | `packages/protocol` — a redundant aggregate of two constants that are exported                                                                       |
| `SpaceKindValue`                  | `packages/protocol`                                                                                                                                  |
| `hasPlaywrightBrowser`            | `scripts/lib/gates.ts`                                                                                                                               |
| `allGates`                        | `scripts/lib/verification-gates.ts`                                                                                                                  |
| `Engine.RootSeed()`               | `server/internal/game`                                                                                                                               |
| `Dialog`                          | `packages/ui` — exported, used by nothing, tested by nothing, and with a latent bug: its cancel handler closed over the first `onClose` it was given |

The per-item guards were kept. `isPlayerJoinAction` and its siblings are used
by `isGameAction`, and `isErrorCode` by `isErrorMessage`; only the top-level
guards were redundant.

### The scripts

The certification pipeline was audited for better options, and four changes came
out of it:

- **A gate can no longer hang the pipeline.** It is killed after a budget and
  the report names it. A pipeline that hangs forever, with no diagnosis, is the
  worst failure mode one can have.
- **The report says _why_ a gate did not run.** "Its precondition was unmet"
  and "an earlier gate failed" are different facts, and the report used to
  blur them. A block in `certify.ts` that was supposed to catch the first case
  was unreachable — the exit above it always fired first.
- **Lint output follows the environment.** In CI it is formatted for GitHub, so
  a lint failure is an annotation on the offending line of the pull request
  rather than a wall of text in the job log.
- **`govulncheck` moved to v1.9.0.**

The bespoke pipeline was kept rather than replaced. A generic task runner would
not do what it does: an exact-tree certification, a dirty-tree refusal, a
mandatory-skip rule, a report that names the certified tree, and a mechanical
check that CI and the pipeline agree.

### Also

- Two audit documents said "17 gates" when there have been 18 since v0.2.10.

## v0.2.13 — clear copy, current dependencies

A dependency and presentation release. No gameplay change, no protocol change,
no API change.

### The UI said things that were not true

The marketing pages described a complete product: side wagers, auction wars,
treasure cards, casino tables, chip physics and "trade desks". None of those are
playable. At the bottom of the same pages, a status strip admitted that only the
board loop exists. Both could not be true, and the confident version was the one
a new player read first.

The site now leads with what is playable. The hero names the actual game loop.
The status section sits directly beneath it. "Built on three bets" became three
facts about how the game works, because "Fortune favors the bold" is not an
explanation of software. The game page dropped its tour of fictional surfaces.
The rules page no longer promises a full rulebook "coming with v0.2", four
releases into v0.2.

The about page keeps its story and loses the purple prose. System taglines now
say what a system does, and the existing status badges say whether it exists.

This matters beyond tone. A player who arrives expecting auctions and finds a
board game has been misled, and the next thing they do is leave.

### The game screen

The lobby tells the player what to do rather than describing the server.
Button hints say what happens, without parentheticals about systems that do not
exist. Wording is consistent: "Create a table" and "Creating table", "Ready"
and "stop being ready". Button labels use a colon instead of a dash.

### Accessibility caught a mistake in the rewrite

The first draft used inline links coloured gold against grey text, with no
underline. Axe failed them with `link-in-text-block` at a 1.28 contrast ratio.
The links are now underlined, so they are distinguishable without colour. The
test suite caught the regression before the release, which is the point of the
test suite.

### A test was rewritten to stop pinning wording

The "hero CTAs point at real routes" test asserted the exact link text. It had
to be changed every time the copy changed, which meant it was really testing
the copy. It now checks that the hero links resolve to real routes. That is the
property worth keeping.

### Dependencies

Every dependency with a compatible update was bumped across the root and all
four workspaces, plus pgx 5.13, x/sync 0.25 and x/text 0.44 on the Go side.

**Solid 2.0 was investigated and skipped.** The latest `vite-plugin-solid`
still declares `solid-js: ^1.7.2`, and `@astrojs/solid-js` declares `^1.9.13`.
There is no coordinated upgrade available, so the framework stays on 1.9.19.

A stale lockfile briefly made `astro check` fail with an emnapi native-module
error. The versions were fine; repeated installs had left conflicting entries
in `bun.lock`. Deleting the lockfile and `node_modules` and resolving afresh
fixed it. `SETUP.md` now says so.

### Pipeline

CI installs with `--frozen-lockfile` again. A tag should resolve the same
packages on every runner and every day; without the flag it does not.

## v0.2.14 — interface redesign and floating toolchains (shipped)

This release changed no engine behaviour. It is a deliberate redesign of both
user-facing surfaces and a small cleanup of the workspace tooling, carried out
under the same 18-gate certification as every correctness fix.

### The redesign

The previous interface was technically accessible — every foreground colour
cleared WCAG AA — but it looked like a template: every section was a rounded
bordered card, every label was uppercase monospace with wide tracking, headings
were all `font-extrabold`, and the hero carried a blurred coloured blob. Colour
was decoration rather than information.

The new design tokens keep one near-neutral surface scale, one warm ivory ink
scale, and a single gold accent. Green is no longer applied to the whole site;
it is reserved for the board itself. Every foreground token was measured against
the new background and still clears AA (ivory 17:1, muted 7.3:1, gold 9:1).
Typography uses a lighter display weight with tighter tracking, normal-case
labels, and a mono face only where text is genuinely code-like.

- **Marketing:** a two-column hero with a CSS-composed board motif, a band of
  four scannable facts, and sections separated by whitespace and a thin rule
  instead of card walls. The navigation is four destinations plus a source
  link, with a 2 px gold underline for the current route. The footer now says
  the project has "a playable board loop".
- **Game:** one primary action at a time, filled gold, with supporting actions
  outlined. Engine vocabulary was replaced with player vocabulary in the panel
  and dock (`active / eliminated / disconnected` → `Playing / Out / Away`, no
  `tick`, plain round counts). The connection state is a dot and a word in the
  top bar; the frame counter is now DEV-only.

Every structural constraint the browser tests rely on was preserved: the
`h1` and `main` landmarks, the navigation links, the config playground, the
hero CTA hrefs, the live two-browser board flow, and zero serious or critical
axe violations.

### Floating toolchains in CI

The commit brief asked to float action versions "where available". No action
in use has a `latest` tag — the major tag (`@v7`, `@v2`) _is_ its floating ref,
and `@main` would run unreleased action code. After two releases lost to
toolchain drift, tracking an action's development branch is the wrong direction.
The majors stay pinned; the **tool versions** float instead:

- `bun-version: latest` (already in place),
- `go-version: stable` in both jobs (a pinned patch drifted into GO-2026-6859),
- `node-version: 'lts/*'` for Playwright's driver.

`SETUP.md` records the decision and the reasoning.

### Scripts

Modest cleanup rather than a rewrite, because the certification's CI-agreement
check depends on the gate definitions staying as they are. The root `test` and
`build` scripts now use one workspace `--filter` expression instead of repeated
path lists, a new `check:all` script folds the three static checks together, and
`SETUP.md` documents the script graph — including why `validate` and `certify`
share one gate-list definition. The script is not named `check`, because that
would shadow Bun's built-in `bun check` typechecker used by `typecheck:ts`. The
gate definitions themselves were not touched.

RSK-1 and PRS-3 remain deliberately open. Deployment work is not part of this
release.

## v0.2.15 — finishing the redesign, and making the docs tell the truth (shipped)

A patch release closing the gaps the v0.2.14 audit found. No engine, protocol
or gate-definition changes.

### The canvas mirror

v0.2.14 rewrote `tokens.css` but left the PixiJS renderer in the retired
palette. `board-stage.ts` declared its colours a "token mirror" with a comment
asking readers to keep them in sync; a comment is not a mechanism. The mirror
now matches the tokens, the inline felt literal was folded into the map, and
`repo sanity` compares every mirror entry against `--hj-color-*` — the same
pattern that holds the protocol document to the wire contract. The logo, both
favicons and `theme-color` were updated too, so the changelog's claim that no
surface keeps the old palette is now true.

### Small correctness fixes

- Five links used `hover:text-gold-300`, which no token defines, so they had no
  hover state. They now brighten to ivory.
- The side panel's four section headings had been downgraded to paragraphs in
  v0.2.14. They are `<h2>` again; the landmark had never changed, which is why
  the browser suite stayed green.
- The two numbered turn steps are an ordered list again, and the mobile drawer
  marks the current route with the same gold underline as the desktop header.
- Engine values no longer surface as player text: connection state, player
  state and end reasons are named in one module and used by the header, the
  banner, the live region, the dock and the screen-reader board. The
  screen-reader description itself was kept — it is the board for a player who
  cannot see the canvas.

### Documentation

The audit found 3,782 lines across 22 documents, 12 stale status lines, a
33-line duplicated section and seven dangling references, including a baseline
document that never existed. Current documents' status lines are now held to
`VERSION` by `repo sanity`, with audit records and `V0_2_*` decision documents
explicitly exempt as historical. The duplicate section and dangling references
were removed, the architecture and design docs now describe the playable game
and the new palette, and the gate list in VALIDATION.md matches the 17 + 1
gates that actually run.

Comments were trimmed, not bulk-deleted: the defect-record comments that carry
a fix's rationale are load-bearing evidence. Only a stale duplicate doc
comment, an orphaned comment block and a file-narration header were removed.

The four dependency ranges that disagreed across workspaces (vitest,
tailwindcss, @tailwindcss/vite, vite-plugin-solid) were aligned to the highest
declared version; the lockfile was refreshed and frozen install still passes.

RSK-1 and PRS-3 remain deliberately open. SQLite was evaluated and rejected:
the persistence layer uses no SQL-side JSON, advisory locks or `RETURNING`, so
a switch is viable, but it would rewrite three migrations, four test files
whose isolation is schema-based, the CI database job and the certified report
for no unblocked functional gain. Deployment remains out of scope.

## v0.2.16 — a net under the interface (shipped)

The audit found that the game client's entire rendered surface had no unit
tests: the browser suite was the only net over two releases of UI changes. This
release adds one without touching a gate definition or the engine.

### What was added

Seven component test files plus a direct test of the shared label module,
built on `@solidjs/testing-library` and jsdom (`apps/game/test/setup.ts`). The
existing store and network tests keep the node environment; component tests
opt into jsdom with a per-file docblock, so `test:ts` still runs one command.

The tests encode the regressions the last two releases fixed:

- the dock has exactly one filled primary action, and a pass action stays
  secondary;
- the side panel keeps its four `<h2>` headings — a plain styled `<p>` looks
  the same but cannot be reached with the heading keys;
- the header states the release and the match on every viewport, and updates
  when the connection changes after mount;
- the lobby keeps the labels and busy wording the browser suite pins;
- the status banner and live region use player words, and the live region is
  mounted before it has anything to announce;
- the screen-reader board keeps its headings and tables and never emits a raw
  status or end reason.

Fixtures live in one module (`apps/game/test/fixtures.ts`) so a component test
does not rebuild a snapshot by hand. `gameStore.reset()` runs before every
case; without it a leaked view would let one case satisfy another's assertions.

`App.tsx` is still covered by the browser suite rather than a component test,
because it owns the socket lifecycle. TESTING.md says so rather than implying
the whole client is unit-tested.

The browser harness ports are now overridable (`HIGHJACK_E2E_WEB_PORT`,
`HIGHJACK_E2E_GAME_PORT`, `HIGHJACK_E2E_SERVER_PORT`). Defaults are unchanged,
so CI is unaffected; the change came from a local run where an unrelated
project held port 8080 and the harness correctly refused to reuse it.

### Not in this release

The first tier of engine test maturity (recorded scenario files, property-based
tests, replay and invariant fuzzing) is the next milestone. RSK-1 and PRS-3
remain open decisions; no deployment or database work was done.

## v0.2.17 — fuzzing the rules (shipped)

The fourth tier of engine test maturity, using Go's native `testing.F`. No
dependency, no gate change, no production code change.

### The gap

Four guarantees in `GAME_ENGINE.md` had no dedicated test: tick discipline
(exactly one tick per accepted action), no-op actions emitting nothing, exactly
two RNG draws per roll in fixed order, and `Clone` deep-copying ownership
without aliasing. The existing suites cover atomicity, determinism, chip
conservation and structural invariants; the new targets assert those as
properties rather than re-implementing them.

### What was added

`server/internal/game/invariant_fuzz_test.go`:

- `FuzzApplyInvariants` drives legal action sequences from a seed and decision
  bytes. Every advertised action must be accepted, advance exactly one tick,
  emit at least one event stamped with that tick, and leave the board
  structurally intact. At each step an unadvertised action is probed: it must
  be refused without mutating state.
- `FuzzRollConsumesTwoDraws` checks the dice against the first two draws of the
  per-tick stream.
- `FuzzCloneDoesNotAlias` mutates a clone's owner, balance, turn and winner and
  asserts the original is unchanged. The winner pointer was the historical
  leak; the value-typed owner is the control case.

The corpus uses the seeds of the two existing deterministic walks plus a few
extra values, so historical defect paths stay guarded. A local fuzzing session
of roughly 20 seconds per target (well over 100,000 executions in total) found
no failure; nothing was added to the repository by that investigation. Fuzz
corpus runs inside the existing `test:go` gate — a longer session is a one-off
investigation, never a new gate, which keeps CI/pipeline agreement intact.

A dead closure in `TestBoardDeterminism` (assigned to `_` and never called) was
removed; the live per-action logging variant was already the one under test.
`GAME_ENGINE.md` and `TESTING.md` now state which maturity tiers exist.

### Not in this release

Recorded scenario files and replay tests remain undone; both overlap existing
inline scenarios and determinism tests, and replay should be its own considered
commit. RSK-1 and PRS-3 remain open decisions. No deployment or database work.

## v0.2.18 — the replay verifier (shipped)

The smallest of the deferred maturity tiers, deliberately kept as its own
commit. One new test file, standard library only; no production code, no
dependency, no gate or CI change.

### The gap

The engine retains data whose only stated purpose was future replay: the root
seed in the snapshot, seed-derived player ids (`DeriveMatchPlayerID`), a
match seed derivable from the root (`DeriveMatchSeed`), and a durable event
payload that keeps the seed (`MarshalEvent`, `event_encode_test.go:34-42`).
Nothing consumed it. The two determinism tests build actions in test code, so
they never prove the retained log is _sufficient_.

### What was added

`server/internal/game/replay_verifier_test.go`:

- `TestReplayVerifierReproducesFinalStateAndEventLog` records a scripted match
  into synthetic `match_events` rows `(tick, seq, kind, payload)` plus a final
  `MarshalGameState` snapshot, then rebuilds the match from genesis. The
  verifier groups rows by tick, treats the `seq 0` event as the action's
  primary event, and reconstructs each of the eight action types from it —
  decoding actor ids from payloads where present, and deriving the actor from
  state for `game_started` (host) and `turn_advanced` (current seat). It
  re-executes with `Engine.Apply` and requires byte-identical event payloads
  and final state.
- `TestReplayVerifierDetectsTamperedEvent` changes a recorded `game_started`
  payload and asserts the verifier reports a mismatch. Without this, a
  verifier that ignored the payload would pass vacuously.

The verifier reads the durable _format_ and proves the replay algorithm. The
real log lives in PostgreSQL behind pgx and is read by the gated persistence
suite; the test says so in its header rather than implying database coverage.

### Not in this release

Table-driven scenario files remain undone (they would duplicate the inline
board scenarios). The conditional-skip gaps in `multiplayer_test.go` need a
production seed seam to fix properly, so they stay. RSK-1 and PRS-3 remain
open decisions. No deployment or database work.

## v0.2.19 — no silent skips (shipped)

A test-only fix closing a hole where two multiplayer regression tests could
silently skip, dropping the very assertions they exist to make.

### The gap

`playUntil` in `multiplayer_test.go` ended in
`t.Skip("scenario did not arise within the action budget")`. Match roots come
from `crypto/rand`, so whether a buy decision or an await-roll state arose was
dice-dependent. When the 800-action walk missed it, the whole test was marked
`SKIP` and none of its delivery assertions ran:

- `TestPurchaseIsDeliveredToBothClientsExactlyOnce` — ack accepted, tick +1,
  buyer debited, `property_bought` delivered to the peer exactly once, other
  balances unchanged;
- `TestDuplicateSequenceIsNotRepublishedToThePeer` — roll ack, `dice_rolled`
  exactly once, a retried sequence re-acked without re-delivery and with no
  tick advance.

Those are the assertions written for the second-client duplication bug. A
green run that skipped them certified nothing about the behaviour.

### What was added

One file, `server/internal/realtime/multiplayer_test.go`:

- `startedMatchWithConfig(t, cfg)` posts a full config override to
  `POST /matches`; `startedMatch` stays a thin wrapper so the other tests are
  untouched.
- `allPropertyConfig()` builds a valid board with go at space 0 and affordable
  properties elsewhere. The opening roll is always 2–12, so it lands on an
  unowned affordable property and the engine must offer a buy decision on the
  first action — the test drives the real HTTP + WS server exactly as a client
  would. The purchase test asserts that phase after the roll with `t.Fatalf`.
- The duplicate-sequence test asserts the initial await-roll state with
  `t.Fatalf` instead of walking.
- `playUntil` is deleted, and two other defensive skips whose preconditions
  cannot legitimately fail became hard failures. No `t.Skip` remains in the
  file.

### Verification and limits

Five consecutive `go test -race ./server/internal/realtime/` runs stayed green.
The change cannot "fail on the unfixed tree" in the strict sense: with a
budget of 800 the old walk almost always reached its predicate (0 skips in
measurement). The durable guarantee is that the assertions can no longer be
bypassed — a missed scenario is now a hard failure, not a skip. This follows
the project's precedent for de-flaking (TST-1) and the v0.2.16–18 pattern of
one stdlib-only test file with no production, dependency, gate or CI change.

RSK-1 and PRS-3 remain open decisions. No deployment or database work.

## v0.2.20 — clean under a stricter light (shipped)

A test-and-cleanup-only release. The three verification tools were run over
the server as an extra check beyond the gates; the actionable findings were
removed, and the non-actionable ones were triaged in writing rather than
"fixed" to make a number go to zero.

### The tool run

- `govulncheck ./server/...` — no vulnerabilities. This matches the existing
  `audit:govuln` gate.
- `go vet ./...` — clean. This is the actual `lint:govet` gate; it was already
  green, so the certification was never at risk.
- `staticcheck ./server/...` — 9 findings before, 1 after.
- `golangci-lint run ./server/...` (default linters, no config) — 16 findings
  before, 7 after.

Neither staticcheck nor golangci-lint is a release gate. Adding one would
require a gate definition, a CI step and a CI-agreement update — a larger
change whose value this cleanup establishes before deciding on it.

### Removed

- `BoardState.spaceByIndex` in `board.go` — never called; its only `fmt` use
  went with it, so the file now has no imports.
- `moneyOf` in `legality_test.go` — never called.
- `client.take`, `client.expect`, `client.awaitEvent` and the `inbox` field in
  `multiplayer_test.go` — a self-contained dead chain (each called only by the
  next, `awaitEvent` by nobody).
- An ineffectual assignment in `board_test.go`.
- The unused `ctx` parameter of `Match.reconcileCommit` and its one caller. The
  function deliberately builds a fresh `context.WithTimeout(context.Background(),
  …)`: the caller's context may have expired during the failed commit, so a
  read-back bounded by it would fail before consulting the cursor. That reason
  is now a comment, so a future reader does not "fix" it by threading `ctx`
  through.
- A stray copy of the `reconcileCommit` doc comment in `ratelimiter.go`. The
  comment documents a v0.2.1 divergence defect (memory one tick behind the
  database, then a primary-key collision bricking the match). It was moved to
  the function it describes rather than deleted — defect rationale is earned
  documentation.

### Deliberately left

- `SA4023` on `match_test.go:1305`: the typed-nil `asInterface == nil`
  comparison is the precondition of `TestRegistryWithoutStoreBehavesAsUnconfigured`.
  It is "never true" by design, which is what the test asserts.
- Two `reflect.Ptr` inlining hints and three `QF1008` embedded-field suggestions
  are style-only and not worth churning stable code.

### Limits

This release has no regression test that fails on the unfixed tree: removing
dead code changes no behaviour. The compiler, `go test -race`, the gate suite
and the linter re-run are the evidence. The remaining deferred items are
unchanged: RSK-1 and PRS-3 are open decisions, table-driven scenario files
would duplicate existing coverage, and no deployment or database work was done.

## v0.2.21 — a test that finally runs (shipped)

A test-only fix closing the last silently-skipped regression the v0.2.19
sweep missed, because that release touched only the realtime suite.

### The gap

`TestWealthTieIsBrokenByLowestSeat` in `audit_regression_test.go` (written in
v0.2.1 for finding ENG-5) had printed `--- SKIP` since the day it was written.
Two defects in the test, both confirmed by execution:

- `:362` discarded the joined state (`_, events :=` instead of `state, events :=`).
  The divergence it meant to build never materialized: the pre-rejoin slice
  remained, so the "orders coincide" guard fired.
- Even with the state captured, the skip condition at `:372` was inverted. The
  rejoiner _does_ take the lowest vacated seat — that is the divergence, not a
  reason to skip.

The guarantee is real: `richestActive` (`board.go:100-118`) must break wealth
ties by lowest seat via `ActivePlayers()`'s seat sort, not by slice order.
After a lobby departure and rejoin the two orders differ, and scanning the
slice awarded a tied victory to the wrong player.

### What changed

- The rejoin's state is captured, and the divergence is asserted directly: the
  newcomer must hold the lowest seat while not being first in the slice. Both
  former `t.Skip` calls are hard failures.
- `TestCloneDeepCopiesWinnerID` and `TestDeclineIsOfferedEvenWhenUnaffordable`
  had defensive skips whose preconditions cannot legitimately fail; they are
  hard failures too. No `t.Skip` remains in either engine test file.

### Evidence

All three tests now print `--- PASS` (the first printed `--- SKIP` before). To
prove the revived test is not vacuous, the production tie-break was temporarily
changed to scan `state.Players` instead of `state.ActivePlayers()`; the test
failed with "tie went to seat 1 (Bit) but the lowest seat is 0 (Dee)". The
production file was then restored and re-verified green.

No production code, dependency, gate or CI change. The durable guarantee is
that the ENG-5 assertion can no longer be bypassed and would fail if the
seat-sort regressed.

### Still open

The remaining deferred items are unchanged. RSK-1 remains the largest known
risk and a deployment-topology decision; PRS-3, auth, live-match restore and
the v0.3 Chaos catalog need product decisions. `staticcheck` as a gate is the
one item answerable inside the repository and remains a decision.

## v0.2.22 — honest dependency placement (shipped)

A package-management cleanup scoped to what the audit found, after verifying
that the workspace layout itself is already native and correct.

### The audit

All five manifests, the lockfile, every build/test config, the gate definitions
and CI were reviewed, and the `--filter` behaviour verified against Bun 1.4.5.
The following are deliberate and were left unchanged: the `workspaces` globs
and `workspace:*` protocol; the path-based `--filter` expressions (they
auto-discover new workspaces); `bunx` reserved for binaries only; the absence
of a `packageManager` pin with the floor stated in `engines.bun`; the
`playwright-core` override and the `typescript`/`bun-types`/`compiler-rs` root
pins; and the separation of gate definitions from developer convenience
scripts. Adding `catalog:` ranges or a `bunfig.toml` would add churn with no
functional benefit at this repo size.

### The two real findings

- `apps/game/package.json` declared `@tailwindcss/vite` and `tailwindcss` as
  runtime `dependencies`, but only `vite.config.ts` imports them — they are
  build-time tooling. The website already lists both under `devDependencies`.
  Moved to match. No runtime effect; classification hygiene.
- `README.md` required Bun ≥ 1.3, while `engines.bun`, `SETUP.md` and
  `repo-sanity.ts` require ≥ 1.4.4 and `bun check` (added in 1.4.3) would not
  exist in 1.3. Corrected to ≥ 1.4.4.

`bun install` refreshed the stale workspace version metadata in `bun.lock`;
`bun install --frozen-lockfile` still resolves with no changes.

### Scope note

The version cascade (VERSION, five manifests, nine current-doc status lines,
changelog, this record) dominates the file count; the two substantive edits are
small. The cascade is the cost of the repository's version convention, not of
the cleanup. No gate, CI, workspace script or dependency range changed.

## v0.2.23 — staticcheck becomes a gate (shipped)

The one deferred item answerable entirely inside the repository, taken after
v0.2.20 reduced staticcheck findings from nine to one. It turns that cleanup
into a permanent guarantee.

### The change

- New validation gate `lint:staticcheck` in `scripts/lib/validation-gates.ts`,
  running `go run honnef.co/go/tools/cmd/staticcheck@2026.2.2 ./server/...`.
  This is the same native `go run <tool>@<version>` pattern the `audit:govuln`
  gate already uses, so no CI install step or new dependency is needed.
- The backend CI job restates the pinned command, as it does for the other Go
  gates (no JS runtime there). The repository-sanity agreement check confirms
  the gate is enforced by CI.
- The single remaining finding, SA4023 on the typed-nil precondition in
  `TestRegistryWithoutStoreBehavesAsUnconfigured`, carries a `lint:ignore` with
  its reason: the "never true" comparison is exactly what the test asserts.

Gate count goes from 18 to 19: 18 validation gates plus `verify:browser`.
VALIDATION.md and CERTIFICATION.md were updated together; the stale
`v0.2.15 targets CERTIFIED` line in CERTIFICATION.md was corrected to v0.2.23.

### Evidence

`bun scripts/gate.ts lint:staticcheck` passes on the clean tree. To prove it is
not vacuous, a dead function was temporarily added to `board.go`; the gate
reported `func deadProbe is unused (U1000)` and failed. The file was restored
and the gate re-verified green. Repository sanity passes, so the new gate is
mechanically tied to CI.

### Still open

This is the last repo-decidable improvement. RSK-1 (multi-instance
correctness, the largest known risk and a blocker for horizontal scaling),
PRS-3, auth/accounts, live-match restore, the v0.3 Chaos catalog, trusted-proxy
handling, metrics/tracing and the deployment/RELEASED record all need a
topology, product or deployment decision that the repository cannot supply.

## v0.2.24 — gates that check what they claim (shipped)

Two certification-integrity gaps, one commit, because both are the same defect
class: a gate whose behaviour diverges from its name and its documentation.

### The format gate wrote files

`format` ran `bun format` (the writing formatter; `bun fmt --help` shows `--check`
is required not to write). CI calls it at `ci.yml:60` in a step literally named
"Format check", but an unformatted tree passed because the gate silently fixed
it. The soundness consequence is real: `certify.ts:66` captures tree identity
before gates run (`:84`), so a gate that mutates the tree can produce a report
naming a tree that is not the one the later gates tested — contradicting
`CERTIFICATION.md`'s definition of `tree`. `CERTIFICATION.md:18` even claimed
`oxfmt --check`, which was never what the gate ran.

Changed to `bun run format:check` (`bun fmt --check`): exits 1 on a file needing
formatting and never writes. Proven by planting an unformatted `fmt_probe.ts`:
the gate failed and the file was unchanged; removing it restored green.

### test:ts omitted apps/web

`test:ts` hardcoded `packages/protocol, packages/ui, apps/game`. Root `bun run
test` filters `./apps/*` and includes web, so a future web unit test would run
locally but never in certification or CI. The exclusion's old reason — `bunx
vitest run` exits 1 with zero tests — is already solved by `apps/web/package.json`'s
`vitest run --passWithNoTests`. Measured: `bunx vitest run` in web exits 1, the
script form exits 0. Appended web to the gate with that flag, scoped so the
other three suites are unchanged.

Added `apps/web/test/systems.test.ts` (status labels + catalog uniqueness, pure
logic, no new deps) and `test/**/*` to web's tsconfig. The new test passes both
vitest and the astro typecheck.

### Mechanical guards

`repo-sanity.ts` now asserts (a) the format gate uses check mode and (b) every
workspace declaring a `test` script appears in the `test:ts` gate. Reverting
either gate fix makes `bun run gate repo` fail with a named message; restoring
them makes it pass. Docs updated: VALIDATION.md gate list and classification
levels (the unused `VERIFIED` level was removed), CERTIFICATION.md format row,
TESTING.md test map.

No new dependency, no change to gate names, and CI still invokes every gate by
name. The version cascade is recorded in the changelog and this section.

## v0.2.25 — resolve the guard's alias, settle the topology (shipped)

Two repo-decidable items closed; SQLite explicitly deferred.

### The format guard resolved the name, not the script

v0.2.24 added a repository-sanity check that the `format` gate uses check mode,
but it inspected the gate command string (`bun run format:check`). Because
`format:check` is itself a label, redefining it in `package.json` as the writing
`bun fmt` kept the guard green while the gate silently rewrote files — the exact
soundness hole v0.2.24 claimed to close. Proven by making that one-line change:
repo sanity stayed green and an unformatted file was rewritten while the format
gate reported PASS.

The guard now resolves a `bun run <script>` alias through the root manifest and
checks the **resolved script body** for `--check`; the alias name no longer
satisfies it. Reverting `format:check` to `bun fmt` now makes `bun run gate repo`
fail with a named message; restoring it passes. Cleanup: fixed stale `oxfmt`
claims in CERTIFICATION.md and SETUP.md (there is no `oxfmt` dependency; the
formatter is `bun fmt`).

### RSK-1 decided: single instance

The deployment topology question was answered: there will only ever be one
backend instance per deployment. RSK-1 is therefore **accepted, not fixed** —
under a single instance the unscoped boot-time `MarkInterrupted` sweep is the
correct restart policy. The register disposition and the deployment README now
state this as a settled decision rather than an open risk. No code change: the
existing behaviour is correct for the chosen topology. PRS-3 (mutex across the
DB commit) remains correct for one instance and bounded at 5 s.

### SQLite deferred

SQLite was re-evaluated in light of the single-instance decision, which removes
the architectural objection (single-writer embedded DB is a perfect topology
fit) and makes the operational simplification real (no Postgres service in dev
or CI, no pgx, no TLS guidance). It was still deferred to its own dedicated
release: the switch is release-grade (~store, three migrations, four test files
whose isolation is PG-schema-based, config, CI DB job, the `test:go:db` gate's
env-gated semantics, and ~6 docs) with no unblocked functional need, and it must
be certified with a real database rather than a skipped gate. The project's
"No oversized refactors" rule applies. No SQLite code was changed here.

## v0.2.26 — SQLite persistence

SQLite replaces PostgreSQL for new writes. The server still runs without a
database when no path is configured. With persistence enabled, match state
and events share a transaction, and boot marks leftover active matches
interrupted. The database gate uses temporary SQLite files and is required
locally and in CI. Existing PostgreSQL data stays in its original database
and backup; see [cutover instructions](../development/SETUP.md#migrations).
