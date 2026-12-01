CREATE TABLE users (
    id           TEXT PRIMARY KEY,
    display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 32),
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE game_configs (
    id             TEXT PRIMARY KEY,
    schema_version INTEGER NOT NULL,
    document       TEXT NOT NULL CHECK (json_valid(document)),
    document_hash  TEXT NOT NULL,
    created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE INDEX idx_game_configs_hash ON game_configs (document_hash);

CREATE TABLE games (
    id               TEXT PRIMARY KEY,
    status           TEXT NOT NULL CHECK (status IN ('lobby', 'playing', 'ended', 'interrupted')),
    config_id        TEXT NOT NULL REFERENCES game_configs (id),
    created_at       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at         TEXT,
    seed_hex         TEXT NOT NULL DEFAULT '',
    current_seat     INTEGER NOT NULL DEFAULT 0,
    current_round    INTEGER NOT NULL DEFAULT 1,
    turn_phase       TEXT NOT NULL DEFAULT ''
        CHECK (turn_phase IN ('', 'await_roll', 'await_buy_decision', 'turn_over')),
    doubles_streak   INTEGER NOT NULL DEFAULT 0,
    award_extra_roll INTEGER NOT NULL DEFAULT 0 CHECK (award_extra_roll IN (0, 1)),
    config_hash      TEXT NOT NULL DEFAULT '',
    cursor           INTEGER NOT NULL DEFAULT 0,
    interrupted      INTEGER NOT NULL DEFAULT 0 CHECK (interrupted IN (0, 1))
) STRICT;

CREATE INDEX idx_games_status ON games (status);

CREATE TABLE game_players (
    game_id    TEXT NOT NULL REFERENCES games (id),
    user_id    TEXT NOT NULL REFERENCES users (id),
    seat       INTEGER NOT NULL CHECK (seat >= 0),
    money      INTEGER NOT NULL CHECK (money >= 0),
    status     TEXT NOT NULL CHECK (status IN ('active', 'eliminated', 'disconnected')),
    joined_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    position   INTEGER NOT NULL DEFAULT 0,
    token_hash TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (game_id, seat),
    UNIQUE (game_id, user_id)
) STRICT;

CREATE UNIQUE INDEX idx_game_players_token
    ON game_players (game_id, token_hash)
    WHERE token_hash <> '';

CREATE TABLE match_snapshots (
    match_id   TEXT PRIMARY KEY REFERENCES games (id) ON DELETE CASCADE,
    state      TEXT NOT NULL CHECK (json_valid(state)),
    cursor     INTEGER NOT NULL,
    written_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE match_events (
    match_id   TEXT NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    tick       INTEGER NOT NULL,
    seq        INTEGER NOT NULL,
    kind       TEXT NOT NULL,
    payload    TEXT NOT NULL CHECK (json_valid(payload)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (match_id, tick, seq)
) STRICT;
