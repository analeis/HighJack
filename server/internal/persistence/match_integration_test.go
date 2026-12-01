package persistence

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/analeis/highjack/server/internal/game"
)

func matchFixture(t *testing.T) (*Store, game.GameConfig, *game.GameState, game.GameID) {
	t.Helper()
	store := integrationDB(t)
	cfg, state, id := createMatchFixture(t, store)
	return store, cfg, state, id
}

func createMatchFixture(t *testing.T, store *Store) (game.GameConfig, *game.GameState, game.GameID) {
	t.Helper()
	cfg := game.DefaultConfig()
	if err := cfg.Validate(); err != nil {
		t.Fatalf("fixture config invalid: %v", err)
	}
	engine, err := game.NewEngine(&cfg, game.Seed{0x0C}, game.MatchRuleset{})
	if err != nil {
		t.Fatal(err)
	}
	id := game.GameID("m_test_" + t.Name())
	state := engine.NewState(id)
	state.Board = game.NewBoardState(&cfg)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := store.CreateMatch(ctx, id, &cfg, state, "00"); err != nil {
		t.Fatalf("create match: %v", err)
	}
	return cfg, state, id
}

func TestCreateAndLoadMatchRoundTrips(t *testing.T) {
	store, cfg, state, id := matchFixture(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	row, err := store.LoadMatch(ctx, id)
	if err != nil {
		t.Fatalf("load match: %v", err)
	}
	if row.ConfigHash == "" || row.SeedHex != "00" {
		t.Fatalf("unexpected metadata: %+v", row)
	}
	// Config survives the SQL round trip byte-identically.
	wantCfg, err := cfg.CanonicalJSON()
	if err != nil {
		t.Fatal(err)
	}
	gotCfg, err := row.Config.CanonicalJSON()
	if err != nil {
		t.Fatal(err)
	}
	if string(gotCfg) != string(wantCfg) {
		t.Fatalf("config diverged after round trip:\n got: %s\nwant: %s", gotCfg, wantCfg)
	}
	if len(row.State.Board.Spaces) != len(state.Board.Spaces) {
		t.Fatalf("board spaces lost: %d vs %d", len(row.State.Board.Spaces), len(state.Board.Spaces))
	}
}

func TestLoadMatchMissingReturnsErrNoMatch(t *testing.T) {
	store := integrationDB(t)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if _, err := store.LoadMatch(ctx, "m_does_not_exist"); err != ErrNoMatch {
		t.Fatalf("expected ErrNoMatch, got %v", err)
	}
}

// TestCommitTransitionPersistsStateAndEvents proves the durability promise:
// one transaction writes the new state, its events, and the cursor.
func TestCommitTransitionPersistsStateAndEvents(t *testing.T) {
	store, _, state, id := matchFixture(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	events := []game.Event{
		&game.BankTransferEvent{PlayerID: "pl_x", Amount: 50, Direction: "to_player", Reason: "pass_go"},
	}
	next := state.Clone()
	next.Tick = state.Tick + 1
	next.Phase = game.PhasePlaying
	next.Turn = game.TurnState{CurrentSeat: 0, Phase: game.TurnAwaitRoll, Round: 1}

	if err := store.CommitTransition(ctx, id, next, events); err != nil {
		t.Fatalf("commit: %v", err)
	}

	row, err := store.LoadMatch(ctx, id)
	if err != nil {
		t.Fatalf("load after commit: %v", err)
	}
	if row.Cursor != next.Tick {
		t.Fatalf("cursor = %d, want %d", row.Cursor, next.Tick)
	}
	if row.State.Phase != game.PhasePlaying {
		t.Fatalf("phase not persisted: %q", row.State.Phase)
	}
	var n int
	if err := store.db.QueryRowContext(ctx, `SELECT count(*) FROM match_events WHERE match_id = ?1`, string(id)).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != len(events) {
		t.Fatalf("events persisted = %d, want %d", n, len(events))
	}
}

// TestCommitTransitionRollsBackOnFailure proves a failed transaction leaves
// no partial state: a bad event payload must not advance the cursor.
func TestCommitTransitionRollsBackOnFailure(t *testing.T) {
	store, _, state, id := matchFixture(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	before, err := store.LoadMatch(ctx, id)
	if err != nil {
		t.Fatal(err)
	}

	// Force a failure inside the transaction after the event inserts: the
	// turn_phase check rejects an unknown phase. The events are written
	// first, so a correct implementation must roll them back too.
	bad := []game.Event{&game.TurnAdvancedEvent{Seat: 1, Round: 1}}
	next := state.Clone()
	next.Tick = state.Tick + 1
	next.Phase = game.PhasePlaying
	next.Turn = game.TurnState{CurrentSeat: 0, Phase: game.TurnPhase("not_a_phase"), Round: 1}
	if err := store.CommitTransition(ctx, id, next, bad); err == nil {
		t.Fatal("expected the constraint violation to fail the commit")
	}

	after, err := store.LoadMatch(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if after.Cursor != before.Cursor || after.State.Tick != before.State.Tick {
		t.Fatalf("failed commit advanced state: cursor %d→%d, tick %d→%d",
			before.Cursor, after.Cursor, before.State.Tick, after.State.Tick)
	}
	// The event written before the failure must not survive either.
	var n int
	if err := store.db.QueryRowContext(ctx, `SELECT count(*) FROM match_events WHERE match_id = ?1`, string(id)).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Fatalf("failed commit left %d event(s) behind; state and log diverged", n)
	}
}

func TestPlayerTokenResolvesOnlyWithinItsMatch(t *testing.T) {
	store, _, _, id := matchFixture(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	p := game.Player{ID: "pl_token_test", Name: "Ace", Seat: 0, Money: 1500, Status: game.PlayerActive}
	const tokenHash = "hash-abc-123"
	if err := store.SavePlayer(ctx, id, p, tokenHash); err != nil {
		t.Fatalf("save player: %v", err)
	}
	got, err := store.PlayerByTokenHash(ctx, id, tokenHash)
	if err != nil {
		t.Fatalf("resolve token: %v", err)
	}
	if got != p.ID {
		t.Fatalf("player = %q, want %q", got, p.ID)
	}
	if _, err := store.PlayerByTokenHash(ctx, "m_other_match", tokenHash); err != ErrNoPlayer {
		t.Fatalf("token must not resolve in another match, got %v", err)
	}
	if _, err := store.PlayerByTokenHash(ctx, id, "wrong-hash"); err != ErrNoPlayer {
		t.Fatalf("wrong token must not resolve, got %v", err)
	}
}

func TestCommitJoinRollsBackOnDuplicateToken(t *testing.T) {
	store, _, state, id := matchFixture(t)
	ctx := t.Context()
	first := game.Player{ID: "pl_first", Name: "Ace", Seat: 0, Money: 1500, Status: game.PlayerActive}
	second := game.Player{ID: "pl_second", Name: "Bee", Seat: 1, Money: 1500, Status: game.PlayerActive}
	const token = "duplicate-token-hash"
	if err := store.SavePlayer(ctx, id, first, token); err != nil {
		t.Fatal(err)
	}

	next := state.Clone()
	next.Tick++
	events := []game.Event{&game.TurnAdvancedEvent{Seat: 1, Round: 1}}
	if err := store.CommitJoin(ctx, id, next, events, second, token); err == nil {
		t.Fatal("expected duplicate token to fail the seat claim")
	}

	row, err := store.LoadMatch(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if row.Cursor != state.Tick || row.State.Tick != state.Tick {
		t.Fatalf("failed join advanced the match: cursor %d, snapshot tick %d", row.Cursor, row.State.Tick)
	}
	var eventsLeft, usersLeft int
	if err := store.db.QueryRowContext(ctx, `
		SELECT (SELECT count(*) FROM match_events WHERE match_id = ?1),
		       (SELECT count(*) FROM users WHERE id = ?2)`, string(id), string(second.ID)).
		Scan(&eventsLeft, &usersLeft); err != nil {
		t.Fatal(err)
	}
	if eventsLeft != 0 || usersLeft != 0 {
		t.Fatalf("failed join left %d events and %d new users", eventsLeft, usersLeft)
	}
}

// TestMarkInterruptedFlags proves leftover matches are made explicit rather
// than silently resumed.
func TestMarkInterruptedFlags(t *testing.T) {
	path := filepath.Join(t.TempDir(), "match ? #.sqlite")
	store := openTestDatabase(t, path)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if _, err := store.Migrate(ctx, "../../migrations"); err != nil {
		t.Fatal(err)
	}
	_, state, id := createMatchFixture(t, store)

	next := state.Clone()
	next.Tick++
	next.Phase = game.PhasePlaying
	next.Turn = game.TurnState{CurrentSeat: 0, Phase: game.TurnAwaitRoll, Round: 1}
	events := []game.Event{&game.TurnAdvancedEvent{Seat: 0, Round: 1}}
	if err := store.CommitTransition(ctx, id, next, events); err != nil {
		t.Fatalf("commit: %v", err)
	}
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	store = openTestDatabase(t, path)
	if applied, err := store.Migrate(ctx, "../../migrations"); err != nil || len(applied) != 0 {
		t.Fatalf("reopen migration = %v, %v; want no changes", applied, err)
	}
	before, err := store.LoadMatch(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if before.State.Phase != game.PhasePlaying || before.Cursor != next.Tick {
		t.Fatalf("reopened phase/cursor = %s/%d, want %s/%d", before.State.Phase, before.Cursor, game.PhasePlaying, next.Tick)
	}
	var count int
	if err := store.db.QueryRowContext(ctx, `SELECT count(*) FROM match_events WHERE match_id = ?1`, string(id)).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != len(events) {
		t.Fatalf("reopened event count = %d, want %d", count, len(events))
	}
	if marked, err := store.MarkInterrupted(ctx); err != nil || marked != 1 {
		t.Fatalf("mark interrupted = %d, %v; want one match", marked, err)
	}
	row, err := store.LoadMatch(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if row.State.Phase != game.PhaseInterrupted || !row.Interrupted {
		t.Fatalf("match should be marked interrupted: %+v", row.State)
	}
}

// --- schema readiness ------------------------------------------------------

func TestCheckSchemaFailsOnAnEmptyDatabase(t *testing.T) {
	store := integrationDBUnmigrated(t)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := store.CheckSchema(ctx); err == nil {
		t.Fatal("an unmigrated database must not pass the schema check")
	}

	if _, err := store.Migrate(ctx, "../../migrations"); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if err := store.CheckSchema(ctx); err != nil {
		t.Fatalf("a migrated database must pass the schema check: %v", err)
	}
}

// Migrations must leave the database untouched when one of them fails, so a bad
// release cannot half-apply.
func TestFailedMigrationLeavesNoRecord(t *testing.T) {
	store := integrationDBUnmigrated(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	// Point the runner at a directory containing one good and one broken file.
	dir := t.TempDir()
	good := "CREATE TABLE mig_probe (id int primary key);"
	broken := "CREATE TABLE mig_broken (id int primary key); INSERT INTO no_such_table VALUES (1);"
	for name, body := range map[string]string{
		"0001_ok.sql":     good,
		"0002_broken.sql": broken,
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	if _, err := store.Migrate(ctx, dir); err == nil {
		t.Fatal("expected the broken migration to fail")
	}

	// The first migration is recorded; the failed one is not, and its table is
	// absent because its transaction rolled back.
	var recorded int
	if err := store.db.QueryRowContext(ctx,
		`SELECT count(*) FROM schema_migrations WHERE version = 2`).Scan(&recorded); err != nil {
		t.Fatal(err)
	}
	if recorded != 0 {
		t.Fatal("a failed migration must not be recorded as applied")
	}
	var brokenTables int
	if err := store.db.QueryRowContext(ctx,
		`SELECT count(*) FROM sqlite_schema WHERE type = 'table' AND name = 'mig_broken'`).Scan(&brokenTables); err != nil {
		t.Fatal(err)
	}
	if brokenTables != 0 {
		t.Fatal("a failed migration must not leave its tables behind")
	}
}
