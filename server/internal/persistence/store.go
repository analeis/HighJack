// Package persistence owns SQLite connectivity, the SQL migration
// runner, and the authoritative match repository.
//
// Boundary: everything above this package works with domain values
// (game.GameState, game.Event) and never touches SQL. A transition and its
// events are written in one transaction, so a match can never be observed
// with state that its event log does not explain.
package persistence

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"os"
	"path/filepath"

	_ "modernc.org/sqlite"

	"github.com/analeis/highjack/server/internal/game"
)

// Store wraps the connection pool. All fields are immutable after Connect.
type Store struct {
	db  *sql.DB
	log *slog.Logger
}

// Connect opens a database file and verifies that SQLite can read it.
func Connect(ctx context.Context, log *slog.Logger, databasePath string) (*Store, error) {
	if databasePath == "" {
		return nil, errors.New("database path is empty")
	}
	path, err := filepath.Abs(databasePath)
	if err != nil {
		return nil, fmt.Errorf("resolve database path: %w", err)
	}
	file, err := os.OpenFile(path, os.O_RDWR|os.O_CREATE, 0o600)
	if err != nil {
		return nil, fmt.Errorf("open database file: %w", err)
	}
	if err := file.Close(); err != nil {
		return nil, fmt.Errorf("close database file: %w", err)
	}
	dsn := url.URL{Scheme: "file", Path: filepath.ToSlash(path)}
	query := dsn.Query()
	query.Add("_pragma", "foreign_keys(1)")
	query.Add("_pragma", "busy_timeout(4000)")
	dsn.RawQuery = query.Encode()
	db, err := sql.Open("sqlite", dsn.String())
	if err != nil {
		return nil, fmt.Errorf("open SQLite database: %w", err)
	}
	// One connection serializes writes from different matches.
	db.SetMaxOpenConns(1)
	store := &Store{db: db, log: log}
	if err := store.Ping(ctx); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}
	return store, nil
}

// Ping verifies that SQLite can access the schema.
func (s *Store) Ping(ctx context.Context) error {
	if s == nil {
		return errors.New("persistence: store is not configured")
	}
	var version int
	return s.db.QueryRowContext(ctx, `PRAGMA schema_version`).Scan(&version)
}

// Close releases all pool resources.
func (s *Store) Close() error {
	if s == nil {
		return nil
	}
	return s.db.Close()
}

// ---- match repository -------------------------------------------------------

// MatchRow is the durable projection of a match plus its full state.
type MatchRow struct {
	Config      game.GameConfig
	State       game.GameState
	ConfigHash  string
	SeedHex     string
	Cursor      uint64
	Interrupted bool
}

// CreateMatch inserts the config, the match row, and the initial snapshot
// in one transaction, so a match is never visible without recoverable
// state.
func (s *Store) CreateMatch(ctx context.Context, id game.GameID, cfg *game.GameConfig, state *game.GameState, seedHex string) error {
	if s == nil {
		return errors.New("persistence: store is not configured")
	}
	doc, err := cfg.CanonicalJSON()
	if err != nil {
		return fmt.Errorf("canonicalize config: %w", err)
	}
	hash, err := cfg.Hash()
	if err != nil {
		return fmt.Errorf("hash config: %w", err)
	}
	stateDoc, err := game.MarshalGameState(state)
	if err != nil {
		return fmt.Errorf("marshal state: %w", err)
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin create match: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO game_configs (id, schema_version, document, document_hash)
		 VALUES (?1, ?2, ?3, ?4)
		 ON CONFLICT (id) DO UPDATE SET document = EXCLUDED.document, document_hash = EXCLUDED.document_hash`,
		string(id)+":config", game.ConfigSchemaVersion, string(doc), hash); err != nil {
		return fmt.Errorf("insert config: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO games (id, status, config_id, seed_hex, config_hash, current_seat, current_round, turn_phase, cursor)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
		string(id), string(state.Phase), string(id)+":config", seedHex, hash,
		state.Turn.CurrentSeat, state.Turn.Round, string(state.Turn.Phase), state.Tick); err != nil {
		return fmt.Errorf("insert game: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO match_snapshots (match_id, state, cursor) VALUES (?1, ?2, ?3)`,
		string(id), string(stateDoc), state.Tick); err != nil {
		return fmt.Errorf("insert snapshot: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit create match: %w", err)
	}
	return nil
}

// CommitTransition atomically persists the new authoritative state and the
// events that produced it, then advances the match's cursor. The caller
// must not broadcast until this returns nil: a failure means the
// transition is not durable and the in-memory state must be discarded.
func (s *Store) CommitTransition(ctx context.Context, id game.GameID, state *game.GameState, events []game.Event) error {
	if s == nil {
		return errors.New("persistence: store is not configured")
	}
	stateDoc, err := game.MarshalGameState(state)
	if err != nil {
		return fmt.Errorf("marshal state: %w", err)
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin commit: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	if err := s.insertEventsTx(ctx, tx, id, events); err != nil {
		return err
	}
	if err := s.upsertMatchRowTx(ctx, tx, id, state); err != nil {
		return err
	}
	if err := s.upsertSnapshotTx(ctx, tx, id, stateDoc, state.Tick); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit transition: %w", err)
	}
	return nil
}

// insertEventsTx appends a transition's events to the durable log. The `seq`
// column is the event's index *within* its transition, so the primary key
// (match_id, tick, seq) is what makes a repeated tick a hard error rather than a
// silent duplicate.
func (s *Store) insertEventsTx(ctx context.Context, tx *sql.Tx, id game.GameID, events []game.Event) error {
	for i, ev := range events {
		payload, err := game.MarshalEvent(ev)
		if err != nil {
			return fmt.Errorf("marshal event %s: %w", ev.Type(), err)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO match_events (match_id, tick, seq, kind, payload)
			 VALUES (?1, ?2, ?3, ?4, ?5)`,
			string(id), ev.Tick(), i, string(ev.Type()), string(payload)); err != nil {
			return fmt.Errorf("insert event %s: %w", ev.Type(), err)
		}
	}
	return nil
}

// upsertMatchRowTx writes the live turn pointers and the durable cursor.
func (s *Store) upsertMatchRowTx(ctx context.Context, tx *sql.Tx, id game.GameID, state *game.GameState) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE games SET status = ?2, current_seat = ?3, current_round = ?4, turn_phase = ?5,
		                  doubles_streak = ?6, award_extra_roll = ?7, cursor = ?8
		 WHERE id = ?1`,
		string(id), string(state.Phase), state.Turn.CurrentSeat, state.Turn.Round,
		string(state.Turn.Phase), state.Turn.DoublesStreak, state.Turn.AwardExtraRoll, state.Tick); err != nil {
		return fmt.Errorf("update game: %w", err)
	}
	return nil
}

// upsertSnapshotTx replaces the authoritative snapshot and its cursor.
func (s *Store) upsertSnapshotTx(ctx context.Context, tx *sql.Tx, id game.GameID, stateDoc []byte, cursor uint64) error {
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO match_snapshots (match_id, state, cursor) VALUES (?1, ?2, ?3)
		 ON CONFLICT (match_id) DO UPDATE SET state = EXCLUDED.state, cursor = EXCLUDED.cursor, written_at = CURRENT_TIMESTAMP`,
		string(id), string(stateDoc), cursor); err != nil {
		return fmt.Errorf("upsert snapshot: %w", err)
	}
	return nil
}

// LoadMatch reconstructs a match from its snapshot. Returns ErrNoMatch when
// the match does not exist.
func (s *Store) LoadMatch(ctx context.Context, id game.GameID) (*MatchRow, error) {
	if s == nil {
		return nil, errors.New("persistence: store is not configured")
	}
	var (
		seedHex     string
		hash        string
		cursor      int64
		interrupted bool
		status      string
		configDoc   []byte
		stateDoc    []byte
	)
	err := s.db.QueryRowContext(ctx,
		`SELECT g.seed_hex, g.config_hash, g.cursor, g.interrupted, g.status, c.document, m.state
		 FROM games g
		 JOIN game_configs c ON c.id = g.config_id
		 JOIN match_snapshots m ON m.match_id = g.id
		 WHERE g.id = ?1`, string(id)).
		Scan(&seedHex, &hash, &cursor, &interrupted, &status, &configDoc, &stateDoc)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNoMatch
	}
	if err != nil {
		return nil, fmt.Errorf("load match: %w", err)
	}
	cfg, err := game.ParseGameConfig(configDoc)
	if err != nil {
		return nil, fmt.Errorf("parse stored config: %w", err)
	}
	state, err := game.UnmarshalGameState(stateDoc)
	if err != nil {
		return nil, fmt.Errorf("parse stored state: %w", err)
	}
	// The games row is the lifecycle authority (it records the boot-time
	// interrupted transition); the snapshot carries gameplay state.
	if phase := game.Phase(status); phase != state.Phase {
		if !phase.Valid() {
			return nil, fmt.Errorf("stored match has unknown status %q", status)
		}
		state.Phase = phase
	}
	return &MatchRow{
		Config:      *cfg,
		State:       *state,
		ConfigHash:  hash,
		SeedHex:     seedHex,
		Cursor:      uint64(cursor),
		Interrupted: interrupted,
	}, nil
}

// SavePlayer upserts a player's membership row including the hashed
// reconnect token.
// SavePlayer writes a seat and its token outside any transition. It is retained
// for administrative and migration use; new seats go through CommitJoin, which
// writes the player row and the transition in one transaction.
func (s *Store) SavePlayer(ctx context.Context, matchID game.GameID, player game.Player, tokenHash string) error {
	if s == nil {
		return errors.New("persistence: store is not configured")
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin save player: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if err := s.upsertPlayerTx(ctx, tx, matchID, player, tokenHash); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit save player: %w", err)
	}
	return nil
}

// upsertPlayerTx writes the user and the seat. Both live in the caller's
// transaction so a seat and its transition are committed or discarded together.
func (s *Store) upsertPlayerTx(ctx context.Context, tx *sql.Tx, matchID game.GameID, player game.Player, tokenHash string) error {
	userID := string(player.ID)
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO users (id, display_name) VALUES (?1, ?2)
		 ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name`,
		userID, player.Name); err != nil {
		return fmt.Errorf("upsert user: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO game_players (game_id, user_id, seat, money, status, position, token_hash)
		 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
		 ON CONFLICT (game_id, seat) DO UPDATE
		   SET money = EXCLUDED.money, status = EXCLUDED.status,
		       position = EXCLUDED.position, token_hash = EXCLUDED.token_hash`,
		string(matchID), userID, player.Seat, int64(player.Money),
		string(player.Status), player.Position, tokenHash); err != nil {
		return fmt.Errorf("upsert player: %w", err)
	}
	return nil
}

// PlayerByTokenHash resolves a reconnect token to its player id within a
// match. Returns ErrNoPlayer when the token does not belong to that match.
func (s *Store) PlayerByTokenHash(ctx context.Context, matchID game.GameID, tokenHash string) (game.PlayerID, error) {
	if s == nil {
		return "", errors.New("persistence: store is not configured")
	}
	var id string
	err := s.db.QueryRowContext(ctx,
		`SELECT user_id FROM game_players WHERE game_id = ?1 AND token_hash = ?2`,
		string(matchID), tokenHash).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNoPlayer
	}
	if err != nil {
		return "", fmt.Errorf("lookup player by token: %w", err)
	}
	return game.PlayerID(id), nil
}

// MarkInterrupted moves every active match to 'interrupted'. Run at
// boot: v0.2 does not restore live matches across process restarts, and an
// interrupted match must be visible as such rather than silently resumed.
func (s *Store) MarkInterrupted(ctx context.Context) (int64, error) {
	if s == nil {
		return 0, errors.New("persistence: store is not configured")
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE games SET status = 'interrupted', interrupted = TRUE
		 WHERE status IN ('lobby', 'playing')`)
	if err != nil {
		return 0, fmt.Errorf("mark interrupted: %w", err)
	}
	return result.RowsAffected()
}

// ErrNoMatch and ErrNoPlayer are the repository's absence signals.
var (
	ErrNoMatch  = errors.New("match not found")
	ErrNoPlayer = errors.New("player not found")
)

// CommitJoin durably records a seat claim: the transition (events, games row and
// snapshot) and the player row with its token hash, in one transaction.
//
// A join used to write only the player row, which left the match's own state
// unable to explain its own event log. Splitting the two writes into one
// transaction means a crash can produce neither or both, never a player that the
// snapshot does not contain.
func (s *Store) CommitJoin(
	ctx context.Context,
	id game.GameID,
	state *game.GameState,
	events []game.Event,
	player game.Player,
	tokenHash string,
) error {
	stateDoc, err := game.MarshalGameState(state)
	if err != nil {
		return fmt.Errorf("marshal join state: %w", err)
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin join: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	if err := s.insertEventsTx(ctx, tx, id, events); err != nil {
		return err
	}
	if err := s.upsertMatchRowTx(ctx, tx, id, state); err != nil {
		return err
	}
	if err := s.upsertSnapshotTx(ctx, tx, id, stateDoc, state.Tick); err != nil {
		return err
	}
	if err := s.upsertPlayerTx(ctx, tx, id, player, tokenHash); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit join: %w", err)
	}
	return nil
}

// CheckSchema reports whether the tables this build needs are present.
func (s *Store) CheckSchema(ctx context.Context) error {
	if s == nil {
		return nil
	}
	required := []string{
		migrationsTableName, "users", "games", "game_configs", "match_snapshots", "match_events", "game_players",
	}
	var missing []string
	for _, table := range required {
		var n int
		if err := s.db.QueryRowContext(ctx,
			`SELECT count(*) FROM sqlite_schema WHERE type = 'table' AND name = ?1`, table).Scan(&n); err != nil {
			return fmt.Errorf("schema check: %w", err)
		}
		if n == 0 {
			missing = append(missing, table)
		}
	}
	if len(missing) > 0 {
		return fmt.Errorf("schema is missing tables: %v", missing)
	}
	return nil
}
