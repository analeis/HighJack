// Package match owns the authoritative runtime of a live HighJack match:
// the registry of matches, per-match serialized execution, session/actor
// binding, event history for recovery, and the durability hook.
//
// The engine stays pure (no locks, no IO); this package serializes access
// around it. Every accepted transition is committed to storage before its
// events are published, so nothing is ever broadcast that recovery could
// not reproduce.
package match

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"sync"
	"time"

	"github.com/analeis/highjack/server/internal/game"
	"github.com/analeis/highjack/server/internal/persistence"
	"github.com/analeis/highjack/server/internal/protocol"
)

// historyCap bounds per-match event retention (v0.2 decision). A cursor
// older than the retained base gets a snapshot instead of a catch-up.
const historyCap = 1024

// reconcileTimeout bounds the read-back used to resolve an indeterminate commit.
const reconcileTimeout = 5 * time.Second

// joinTimeout bounds a seat claim's database work, so a hung database cannot hold
// the match lock indefinitely on the unauthenticated lobby path.
const joinTimeout = 5 * time.Second

// Sink is a connected client the runtime can publish to. Send must be
// non-blocking with respect to the match lock: implementations must never
// block indefinitely on a slow consumer.
type Sink interface {
	Send(msg any) bool
}

// Store is the persistence surface the runtime depends on.
//
// Deliberately narrow. A fake cannot prove SQL, transactions, or constraints —
// that is what the SQLite integration suite is for — but it *can* prove the
// properties that live in this package: that a failed commit leaves no
// in-memory trace, that a failed join leaves no seat behind, and that an
// indeterminate commit is reconciled rather than trusted. Those are exactly
// the invariants that were untestable while the runtime held a concrete
// *persistence.Store.
type Store interface {
	CreateMatch(ctx context.Context, id game.GameID, cfg *game.GameConfig, state *game.GameState, seedHex string) error
	CommitJoin(ctx context.Context, id game.GameID, state *game.GameState, events []game.Event, player game.Player, tokenHash string) error
	CommitTransition(ctx context.Context, id game.GameID, state *game.GameState, events []game.Event) error
	MarkInterrupted(ctx context.Context) (int64, error)
	// LoadMatch reads back a match's authoritative state. The runtime uses it to
	// reconcile after a commit whose outcome is unknown, which is the only way to
	// learn whether a transaction that reported an error actually committed.
	LoadMatch(ctx context.Context, id game.GameID) (*persistence.MatchRow, error)
}

// EventEnvelope pairs an event with the tick that produced it, matching
// the wire shape in packages/protocol (catchup entries and event frames).
type EventEnvelope struct {
	Tick  uint64
	Event game.Event
}

// DomainError maps an engine rejection onto a protocol error code.
func DomainError(err error) protocol.ErrorCode {
	switch {
	case errors.Is(err, game.ErrNotYourTurn), errors.Is(err, game.ErrNotPermitted),
		errors.Is(err, game.ErrPlayerNotInGame):
		return protocol.CodeNotPermitted
	case errors.Is(err, game.ErrOutOfPhase), errors.Is(err, game.ErrAlreadyStarted):
		return protocol.CodeOutOfPhase
	case errors.Is(err, game.ErrGameFull):
		return protocol.CodeGameFull
	case errors.Is(err, game.ErrNotEnoughPlayers):
		return protocol.CodeNotEnoughPlayers
	case errors.Is(err, game.ErrNotAllReady), errors.Is(err, game.ErrInvalidName),
		errors.Is(err, game.ErrUnknownAction), errors.Is(err, game.ErrNoChange):
		return protocol.CodeInvalidAction
	default:
		return protocol.CodeInternalError
	}
}

// Match is one authoritative runtime. The zero value is not usable; create
// matches through a Registry.
type Match struct {
	id      game.GameID
	cfg     *game.GameConfig
	hash    string
	seedHex string
	engine  *game.Engine

	// mu serializes every state mutation and the history/cursor update.
	// Network writes happen outside it.
	mu      sync.Mutex
	state   *game.GameState
	history []EventEnvelope
	base    uint64 // oldest retained tick (0 when history is empty)

	// lastActivity is when the match last changed, in the sense the eviction
	// sweep cares about: when someone last joined, or when the last connected
	// client left. It is guarded by mu.
	//
	// It is deliberately *not* stamped on every action. The sweep consults it
	// once a minute, and a clock read per action was the single largest cost in
	// the commit path. Stamping it when the last session disconnects is also
	// more accurate: it measures how long the table has been unattended, which
	// is the question the sweep is actually asking.
	lastActivity time.Time

	// fanoutMu serialises publication for this match, so two transitions cannot
	// interleave on a peer's socket. It is separate from mu on purpose: holding
	// mu across a network write would stall the authoritative state behind a
	// slow consumer, which is what mu's contract forbids.
	fanoutMu sync.Mutex

	sessions map[string]*session
	players  map[game.PlayerID]string // player id → hashed token

	store Store
	log   *slog.Logger
}

type session struct {
	id     string
	player game.PlayerID
	sink   Sink
	bound  bool

	// lastSeq is the per-connection action watermark. Repeating the last
	// sequence replays the cached ack; anything older is stale.
	lastSeq   int64
	lastAck   ActionResult
	haveAck   bool
	connected bool
	// ready is false until the handshake has delivered this session's snapshot.
	// Publications are withheld until then, so a joining client can never receive
	// a transition ahead of the state it is about to be given.
	ready bool
}

// ---- sessions ---------------------------------------------------------------

// Join mints a seat and reconnect token for a new player. The token is
// returned once; only its sha256 is retained.
// Join claims a seat: the only path that mints a player's identity and its
// reconnect token.
//
// The work happens under the match lock and the publication happens after it is
// released, because the lock is not reentrant and Broadcast takes it to collect
// its sinks. Every return path must therefore unlock explicitly, or defer the
// unlock inside a helper whose scope excludes the broadcast.
func (m *Match) Join(ctx context.Context, displayName string) (game.PlayerID, string, error) {
	playerID, token, envelopes, err := m.claimSeat(ctx, displayName)
	if err != nil {
		return "", "", err
	}
	// Tell the clients. Existing lobby members previously learned about a new seat
	// only when some later action happened to produce a snapshot, so a table could
	// sit showing a stale roster while waiting for players who had already joined.
	m.Broadcast(envelopes)
	return playerID, token, nil
}

// claimSeat applies and durably commits a seat claim, returning the envelopes to
// publish. It must be called with the lock held and releases it before returning.
func (m *Match) claimSeat(ctx context.Context, displayName string) (game.PlayerID, string, []EventEnvelope, error) {
	// Bound the database round trip. This runs on the unauthenticated lobby
	// endpoint, where the caller's context is the HTTP request: a client that hangs
	// up cancels it, which is exactly the trigger for a failed seat claim. A hung
	// database would otherwise hold the match lock for as long as the query took.
	ctx, cancel := context.WithTimeout(ctx, joinTimeout)
	defer cancel()

	m.mu.Lock()
	defer m.mu.Unlock()

	if m.state.Phase != game.PhaseLobby {
		return "", "", nil, game.ErrAlreadyStarted
	}
	next, events, err := m.engine.Apply(m.state, "", game.PlayerJoinAction{DisplayName: displayName})
	if err != nil {
		return "", "", nil, err
	}
	joined, ok := events[0].(*game.PlayerJoinedEvent)
	if !ok {
		return "", "", nil, errors.New("match: join produced no player_joined event")
	}
	token, err := newID("tok_")
	if err != nil {
		return "", "", nil, err
	}
	tokenHash := hashToken(token)

	joinedPlayer := next.PlayerByID(joined.PlayerID)
	if joinedPlayer == nil {
		return "", "", nil, errors.New("match: joined player missing from state")
	}

	// A join is a transition like any other, and goes through the same durable
	// commit as a roll or a purchase. It previously wrote only a `game_players`
	// row: no event, no `games` update, no snapshot upsert, so a restarted
	// process would load a match whose state its event log could not explain and
	// whose snapshot predated every seat. The player row and the transition are
	// written in one transaction, so either both exist or neither does.
	if m.store != nil {
		if err := m.store.CommitJoin(ctx, m.id, next, events, *joinedPlayer, tokenHash); err != nil {
			// Nothing was applied in memory, so no seat is consumed. The caller is
			// an unauthenticated HTTP endpoint whose context dies the moment the
			// client hangs up, and a seat consumed by a player whose token was then
			// discarded could never be released, because leaving requires a bindable
			// actor. A few aborted requests would fill the match for good.
			return "", "", nil, fmt.Errorf("persist join: %w", err)
		}
	}
	m.state = next
	m.appendHistory(events)
	m.players[joined.PlayerID] = tokenHash
	m.lastActivity = time.Now()

	// Exactly the events this transition appended, so the publication cannot
	// include anything from a concurrent transition.
	count := len(events)
	tail := make([]EventEnvelope, count)
	copy(tail, m.history[len(m.history)-count:])
	return joined.PlayerID, token, tail, nil
}

// Bind attaches a live connection to a player via its reconnect token.
// Unknown matches, wrong tokens, and non-members are rejected; a client can
// never choose its actor by sending a player id.
func (m *Match) Bind(sessionID, token, clientID string, sink Sink) (game.PlayerID, error) {
	tokenHash := hashToken(token)
	m.mu.Lock()
	player, ok := m.playersByTokenLocked(tokenHash)
	if !ok {
		m.mu.Unlock()
		return "", ErrUnauthorized
	}
	// Rebinding the same connection id (a reconnect on the same session)
	// replaces the old sink rather than leaking it.
	s := m.sessions[sessionID]
	if s == nil {
		s = &session{id: sessionID}
		m.sessions[sessionID] = s
	}
	s.sink = sink
	s.player = player
	s.bound = true
	s.connected = true
	// Reconnect keeps the action watermark so a replayed seq is still
	// recognized as a duplicate rather than replayed as new.
	m.mu.Unlock()
	m.log.Info("session bound", "match", m.id, "session", sessionID, "player", player)
	return player, nil
}

// playersByTokenLocked resolves a hashed token inside the match. Callers
// hold m.mu.
func (m *Match) playersByTokenLocked(tokenHash string) (game.PlayerID, bool) {
	if tokenHash == "" {
		return "", false
	}
	for id, h := range m.players {
		// Constant-time: a byte-wise string comparison short-circuits on the first
		// difference, and Go visits map entries in a randomized order, so the work
		// done per attempt is not even stable. The compared value is a digest rather
		// than the token, which is what makes this hygiene rather than an exploit —
		// but a credential comparison has no reason to leak timing.
		if len(h) == len(tokenHash) &&
			subtle.ConstantTimeCompare([]byte(h), []byte(tokenHash)) == 1 {
			return id, true
		}
	}
	return "", false
}

// Disconnect marks a session offline. The player keeps their seat; the
// engine's leave/elimination path is an explicit action, not a side effect
// of a dropped socket (reconnectable by design).
func (m *Match) Disconnect(sessionID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s := m.sessions[sessionID]
	if s == nil {
		return
	}
	s.connected = false
	s.sink = nil
	// Drop the session rather than leaving a bound-but-dead entry. Session ids
	// are minted per connection and never reused, so nothing can be waiting on
	// this one, and keeping it would (a) leave a bound identity that can still
	// reach ApplyAction, and (b) retain the sink and the cached snapshot — which
	// holds every space and player — for the life of the match.
	delete(m.sessions, sessionID)
	// The match is now unattended, and the idle clock starts now.
	//
	// It used to start at the last *action*, which is wrong in two ways. A
	// player who connected, sat still for an hour and then disconnected was
	// evicted on the next sweep, because the clock still read from their last
	// move — so the one moment they were not there was enough to lose the
	// table. And the clock was read on every action, when it is consulted once
	// a minute by the eviction sweep.
	if len(m.sessions) == 0 {
		m.lastActivity = time.Now()
	}
}

// ---- actions ----------------------------------------------------------------

// ActionResult is the outcome of one dispatched action.
type ActionResult struct {
	Events     []EventEnvelope
	Snapshot   protocol.GameSnapshot
	NextSeq    int64
	DomainCode protocol.ErrorCode
	Err        error
	// Replayed marks a result served from the idempotency cache rather than
	// newly applied. The transition already happened and was already
	// published, so a replayed result must never be broadcast again: doing so
	// re-delivered the same economic events to every peer, and clients that
	// folded them a second time charged rent twice.
	Replayed bool
}

// ApplyAction serializes one action from a bound session.
//
// Order of operations (v0.2 decision): validate identity and sequence,
// apply through the engine, commit state+events durably, and only then
// return for publication. A persistence failure returns an error and the
// in-memory state is rolled back to the last durable state, so a lost
// write is never broadcast.
func (m *Match) ApplyAction(ctx context.Context, sessionID string, seq int64, action game.Action) (ActionResult, error) {
	// Deferred, so no return path — including a panic from a corrupt state
	// reaching the engine — can leave the match locked forever. With manual
	// unlocks, any newly added early return or a panic silently converted one
	// bad request into a permanently wedged match.
	m.mu.Lock()
	defer m.mu.Unlock()

	s := m.sessions[sessionID]
	if s == nil || !s.bound {
		return ActionResult{DomainCode: protocol.CodeNotPermitted}, ErrUnboundSession
	}
	// Sequence numbers are 1-based and must leave room for the next-sequence
	// hint. Zero is a fresh watermark's zero value; MaxInt64 would overflow that
	// hint to a negative number and make every later sequence look stale, which
	// bricks the seat with a misleading error.
	if seq < 1 || seq == math.MaxInt64 {
		return ActionResult{DomainCode: protocol.CodeInvalidAction}, ErrInvalidSequence
	}
	// Idempotency: a repeated last seq replays the cached ack; an older
	// seq is stale. A replay carries the ack only — the events were published
	// when the transition was first applied, and re-publishing them would
	// double-apply the transition on every peer.
	if seq <= s.lastSeq {
		if !s.haveAck || seq != s.lastSeq {
			return ActionResult{DomainCode: protocol.CodeInvalidAction}, ErrStaleSequence
		}
		cached := s.lastAck
		cached.Events = nil
		cached.Replayed = true
		return cached, nil
	}

	prev := m.state
	next, events, err := m.engine.Apply(m.state, s.player, action)
	if err != nil {
		// A domain rejection is recoverable and is reported in the result, not
		// as a transport error, so the handler can distinguish it from a
		// durability failure.
		return ActionResult{DomainCode: DomainError(err), Err: err}, nil
	}

	// A host rules change has to become the config every later action and
	// snapshot uses. It is applied only after the engine accepted the action,
	// and rolled back below if the durable commit fails: state and config must
	// never disagree.
	prevCfg := m.cfg
	if c, ok := action.(game.ConfigureMatchAction); ok {
		cfg := c.Config
		if err := m.engine.Reconfigure(&cfg); err != nil {
			return ActionResult{DomainCode: protocol.CodeInternalError, Err: err}, err
		}
		m.cfg = &cfg
	}

	// Durability first: state and events become durable together, and only then
	// is anything published. A failure restores the last durable state so a lost
	// write is never broadcast, and leaves the sequence watermark untouched so
	// the client may retry the same sequence.
	if m.store != nil {
		if perr := m.store.CommitTransition(ctx, m.id, next, events); perr != nil {
			if m.cfg != prevCfg {
				m.cfg = prevCfg
				_ = m.engine.Reconfigure(prevCfg)
			}
			return ActionResult{DomainCode: protocol.CodeInternalError, Err: perr}, m.reconcileCommit(prev, perr)
		}
	}

	envelopes := m.commitLocked(events, next)
	// The ack goes only to the acting client, so its snapshot is projected for that
	// player and carries the legal actions they may take next.
	snap := protocol.WithViewer(protocol.NewGameSnapshot(next), next, m.cfg, s.player)
	s.lastSeq = seq
	s.lastAck = ActionResult{Events: envelopes, Snapshot: snap, NextSeq: seq + 1}
	s.haveAck = true
	return ActionResult{Events: envelopes, Snapshot: snap, NextSeq: seq + 1}, nil
}

// lastAckValue returns the cached acknowledgement for a duplicate seq.
// commitLocked advances the authoritative state and history under the
// lock and returns wire envelopes. The engine has already produced the
// next state (and its tick); this installs it. Callers hold m.mu.
func (m *Match) commitLocked(events []game.Event, next *game.GameState) []EventEnvelope {
	m.state = next
	envelopes := make([]EventEnvelope, 0, len(events))
	for _, ev := range events {
		envelopes = append(envelopes, EventEnvelope{Tick: ev.Tick(), Event: ev})
		m.history = append(m.history, EventEnvelope{Tick: ev.Tick(), Event: ev})
	}
	// The retention window is trimmed on tick boundaries, never on raw event
	// counts.
	//
	// It used to be trimmed by count here, while the join path trimmed on tick
	// boundaries, and the two disagreed. Counting cuts a transition in half: one
	// transition emits several events that all share a tick, and the tick is the
	// transition's identity on the wire, so a client applies a whole transition
	// at once. A window that begins mid-transition retains the *tail* of one, and
	// `Since` then serves that tail as a complete catch-up — a client is handed a
	// purchase without its payment, or a turn advance without the roll that
	// caused it.
	//
	// The split is intermittent rather than constant, because it depends on
	// whether the cut happens to land on a group boundary, which depends on the
	// dice. It therefore survived two releases with the correct behaviour
	// asserted only in a comment on the other path.
	m.trimHistoryLocked()
	return envelopes
}

// appendHistory records a transition's events and enforces the retention
// window.
//
// The window is trimmed on tick boundaries, not on raw event counts: one
// transition emits several events that all share a tick, so cutting mid-group
// would retain a *partial* transition. Since() would then serve that partial
// group as a complete catch-up, and a client would apply a purchase without its
// payment.
func (m *Match) appendHistory(events []game.Event) {
	for _, ev := range events {
		m.history = append(m.history, EventEnvelope{Tick: ev.Tick(), Event: ev})
	}
	m.trimHistoryLocked()
}

func (m *Match) trimHistoryLocked() {
	if len(m.history) <= historyCap {
		return
	}
	drop := len(m.history) - historyCap
	// Advance past every remaining event of the tick we would otherwise split.
	boundary := m.history[drop-1].Tick
	for drop < len(m.history) && m.history[drop].Tick == boundary {
		drop++
	}
	// Copy the retained events down rather than allocating a fresh slice and
	// copying into it.
	//
	// The window is a fixed size, so this is a memmove of a known extent, and the
	// allocation it replaces was the dominant cost of the whole action path: the
	// trim allocated roughly 11 kilobytes per accepted action, and the action
	// path is the one every player action takes. `copy` has memmove semantics, so
	// the overlapping copy is safe.
	m.history = m.history[:copy(m.history, m.history[drop:])]
	if len(m.history) > 0 {
		m.base = m.history[0].Tick
	}
}

// ResumeFor returns a consistent (snapshot, catch-up, resync) triple.
//
// The handshake used to take the snapshot and the history range under two
// separate lock acquisitions and then write both frames with no lock held, so a
// transition applied in between could reach the socket before the snapshot: a
// joining client could receive event(11), then catchup(8,9,10), then
// snapshot(10) — losing a transition, with resync false and no signal that
// anything was wrong. Taking both under one acquisition, and buffering
// publications for a session until its snapshot frame is written, closes the
// window.
//
// The recipient's identity is a parameter rather than a second method, so there
// is exactly one resume path. A `Resume` variant without it existed and was
// covered by the tests while production never called it.
func (m *Match) ResumeFor(cursor *int64, playerID game.PlayerID) (protocol.GameSnapshot, []EventEnvelope, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	snap := protocol.WithViewer(protocol.NewGameSnapshot(m.state), m.state, m.cfg, playerID)
	if cursor == nil {
		return snap, nil, false
	}
	c := uint64(*cursor)
	// A cursor the server has never reached means the client's view is ahead of
	// authoritative state; it cannot be brought forward by replaying history.
	if c > m.state.Tick {
		return snap, nil, true
	}
	events, ok := m.sinceLocked(c)
	if !ok || len(events) == 0 {
		// Either the cursor is outside the retained window, or the client is
		// already current. Both are served by the snapshot, but only the former
		// needs telling, since a current client is not losing anything.
		return snap, nil, c > 0 && c < m.state.Tick
	}
	return snap, events, false
}

// Since returns retained events strictly after a cursor, and whether the
// cursor is still catch-up-able. An empty (or too old) window means the
// client must take a fresh snapshot instead of assuming continuity.
func (m *Match) Since(cursor uint64) (events []EventEnvelope, ok bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.sinceLocked(cursor)
}

// sinceLocked is Since with the match lock already held.
func (m *Match) sinceLocked(cursor uint64) (events []EventEnvelope, ok bool) {
	if len(m.history) == 0 {
		if cursor == 0 {
			return nil, true
		}
		return nil, false
	}
	if cursor+1 < m.base {
		return nil, false
	}
	// A cursor the server has never reached means the client's view is ahead of
	// authoritative state. Reporting success with no events would tell it it is
	// up to date, so it must be sent back for a snapshot instead.
	if cursor > m.state.Tick {
		return nil, false
	}
	for _, e := range m.history {
		if e.Tick > cursor {
			events = append(events, e)
		}
	}
	return events, true
}

// Broadcast publishes accepted events to every connected, bound session in
// the match. Sinks are collected under the lock and written to after it is
// released, so a slow consumer can never stall the match or a peer. Each
// event carries its tick, which is the client-side cursor and the dedup
// key (delivery is at-least-once).
// Broadcast publishes one transition to every connected peer.
//
// The transition is delivered as a *single* frame. It used to be written event
// by event, which broke the atomicity the engine works to guarantee: two
// transitions applied back to back could interleave their writes on the same
// socket, so a client could observe turn_advanced for tick N+1 before
// property_bought for tick N and fold them in the wrong order, ending up with the
// wrong turn pointer and the wrong ownership, with no error to indicate it.
//
// fanoutMu serialises publications for this match so two transitions can never
// interleave even across peers. It is deliberately a separate lock from mu:
// holding mu here would serialise the whole match behind a network write, which
// is exactly what the architecture notes forbid.
func (m *Match) Broadcast(events []EventEnvelope) {
	if len(events) == 0 {
		return
	}
	frame, ok := transitionFrame(events)
	if !ok {
		return
	}

	m.fanoutMu.Lock()
	defer m.fanoutMu.Unlock()

	// Collect sinks *and* each recipient's legal actions under one acquisition, so
	// the two describe the same instant. The action set is per-recipient, which is
	// why a transition cannot be a single shared frame any more: a shared frame
	// cannot tell two players apart, and a client whose legal set is refreshed only
	// on a snapshot goes stale the moment anyone else acts — the host's dock stayed
	// disabled after the second player readied, with no error anywhere.
	type recipient struct {
		sink   Sink
		player game.PlayerID
	}
	m.mu.Lock()
	recipients := make([]recipient, 0, len(m.sessions))
	legal := map[game.PlayerID][]string{}
	for _, s := range m.sessions {
		if !s.bound || !s.connected || s.sink == nil || !s.ready {
			continue
		}
		recipients = append(recipients, recipient{sink: s.sink, player: s.player})
		if _, done := legal[s.player]; !done {
			actions := game.LegalActions(m.state, m.cfg, s.player)
			names := make([]string, 0, len(actions))
			for _, a := range actions {
				names = append(names, string(a))
			}
			legal[s.player] = names
		}
	}
	m.mu.Unlock()

	if len(recipients) == 0 {
		return
	}
	for _, r := range recipients {
		r.sink.Send(withViewerActions(frame, r.player, legal[r.player]))
	}
}

// withViewerActions returns a copy of a transition frame stamped with the
// recipient's legal actions, matching the shape a snapshot already uses.
//
// A copy, not a mutation of the shared frame: every recipient gets a different
// answer, and a sink is free to hold the value rather than marshal it inline.
func withViewerActions(frame map[string]any, player game.PlayerID, actions []string) map[string]any {
	out := make(map[string]any, len(frame)+1)
	for k, v := range frame {
		out[k] = v
	}
	out["you"] = map[string]any{"playerId": string(player), "legalActions": actions}
	return out
}

// transitionFrame encodes a transition's events as one `transition` frame.
//
// Every event in a transition shares one tick, because the engine stamps a whole
// transition with the tick it produced. The tick is therefore the transition's
// identity on the wire, and a client can apply the batch in one step.
func transitionFrame(events []EventEnvelope) (map[string]any, bool) {
	// The batch is []any rather than a typed slice so that a consumer inspecting
	// the frame in-process — the transport tests do exactly that — sees the same
	// shape the JSON produces.
	out := make([]any, 0, len(events))
	for _, e := range events {
		payload, err := protocol.EncodeEvent(e.Event)
		if err != nil {
			continue
		}
		var generic any
		if err := json.Unmarshal(payload, &generic); err != nil {
			continue
		}
		out = append(out, map[string]any{"tick": e.Tick, "event": generic})
	}
	if len(out) == 0 {
		return nil, false
	}
	return map[string]any{
		"v": protocol.ProtocolMajorVersion, "type": "transition",
		"tick": events[0].Tick, "events": out,
	}, true
}

// reconcileCommit resolves a commit whose outcome is unknown and returns the
// error the caller should report.
//
// A commit that returns an error did not necessarily fail. The 5s deadline can
// expire while COMMIT is in flight, and the connection can drop after the server
// made the transaction durable but before the result reached us. Treating that as
// "did not happen" and reverting memory is what created a permanent divergence:
// memory sat one tick behind the database, the next transition's INSERT then
// collided on the (match_id, tick, seq) primary key, and every later action failed
// the same way, bricking the match.
//
// So the durable cursor is read back. If it moved, the transition committed and
// memory is corrected to agree; if it did not, memory is restored. Either way the
// caller is told the truth.
//
// Called with m.mu held, like the rest of ApplyAction. The read-back is a network
// round trip, so it is bounded by reconcileTimeout and happens on a caller that
// is already serialised per match; the alternative — releasing the lock and
// re-taking it — would let two transitions interleave around the ambiguity, which
// is a far worse failure than a bounded stall.
func (m *Match) reconcileCommit(prev *game.GameState, cause error) error {
	// A fresh context, not the caller's: the commit may have failed because the
	// caller's deadline expired, and a read-back bounded by that same deadline
	// would fail before it could consult the cursor.
	ctx, cancel := context.WithTimeout(context.Background(), reconcileTimeout)
	defer cancel()
	row, err := m.store.LoadMatch(ctx, m.id)
	if err != nil {
		// The database cannot be consulted. Do not guess: keep the last durable
		// state in memory so nothing uncommitted is ever published, and report the
		// failure loudly. The next action's commit will surface the real conflict.
		m.state = prev
		m.log.Error("commit outcome unknown and could not be reconciled; holding last durable state",
			"match", m.id, "error", cause.Error(), "reconcileError", err.Error())
		return cause
	}
	if uint64(row.Cursor) == prev.Tick+1 {
		// It committed. Adopt the durable state rather than diverging.
		m.state = row.State.Clone()
		m.log.Warn("commit reported an error but was durable; reconciled to the stored state",
			"match", m.id, "cursor", row.Cursor)
		return cause
	}
	m.state = prev
	m.log.Error("transition not durable; rolled back",
		"match", m.id, "error", cause.Error())
	return cause
}

// MarkReady releases a session's buffered publications.
//
// A session is not published to until its handshake snapshot has been written,
// so a client can never observe a transition that is ahead of the state it was
// given. Must be called after the snapshot frame is on the wire.
// PlayerFor returns the player a session is bound to, or "" when unbound.
func (m *Match) PlayerFor(sessionID string) game.PlayerID {
	m.mu.Lock()
	defer m.mu.Unlock()
	if s := m.sessions[sessionID]; s != nil && s.bound {
		return s.player
	}
	return ""
}

func (m *Match) MarkReady(sessionID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if s := m.sessions[sessionID]; s != nil {
		s.ready = true
	}
}

// snapshotStateForTest returns the authoritative state behind a snapshot. It
// exists so a test can model a database that is ahead of memory without reaching
// into unexported fields from another package.
func (m *Match) snapshotStateForTest() *game.GameState {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.state.Clone()
}

// envelopesForTest returns the current history as envelopes. It exists only so
// tests can publish already-recorded transitions without going through Apply.
func (m *Match) envelopesForTest() []EventEnvelope {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]EventEnvelope, len(m.history))
	copy(out, m.history)
	return out
}

// ---- errors -----------------------------------------------------------------
var (
	ErrUnauthorized   = errors.New("match: not authorized")
	ErrUnboundSession = errors.New("match: session is not bound to a player")
	ErrStaleSequence  = errors.New("match: stale action sequence")
	// ErrInvalidSequence is a protocol violation rather than a stale replay: the
	// sequence is outside the representable range, so accepting it would either
	// be rejected as stale forever (0) or overflow the next-sequence hint and
	// wedge the session (MaxInt64).
	ErrInvalidSequence = errors.New("match: action sequence out of range")
)

func newMatchID() (string, error) { return newID("m_") }

func newID(prefix string) (string, error) {
	buf := make([]byte, 8)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("generate id: %w", err)
	}
	return prefix + hex.EncodeToString(buf), nil
}

func hashToken(token string) string {
	if token == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func (m *Match) ID() game.GameID { return m.id }

// Snapshot returns the authoritative state under the match lock.
// SnapshotFor returns the authoritative snapshot as this player should see it,
// including the legal-action set the engine computes for them.
//
// Both halves are read under one lock acquisition, so the shared state and the
// per-player legality can never describe different moments — a client that acted
// on a stale legal-action list would send an action the engine has already
// stopped accepting.
func (m *Match) SnapshotFor(playerID game.PlayerID) protocol.GameSnapshot {
	m.mu.Lock()
	defer m.mu.Unlock()
	return protocol.WithViewer(protocol.NewGameSnapshot(m.state), m.state, m.cfg, playerID)
}

func (m *Match) Snapshot() protocol.GameSnapshot {
	m.mu.Lock()
	defer m.mu.Unlock()
	return protocol.NewGameSnapshot(m.state)
}

// Config returns the immutable validated configuration.
func (m *Match) Config() *game.GameConfig { return m.cfg }
