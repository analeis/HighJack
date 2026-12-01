package persistence

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/analeis/highjack/server/internal/logging"
)

func openTestDatabase(t *testing.T, path string) *Store {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	log := logging.New(logging.Options{Service: "highjack-test", Level: logging.LevelWarn})
	store, err := Connect(ctx, log, path)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	t.Cleanup(func() {
		if err := store.Close(); err != nil {
			t.Error(err)
		}
	})
	return store
}

func integrationDBUnmigrated(t *testing.T) *Store {
	t.Helper()
	return openTestDatabase(t, filepath.Join(t.TempDir(), "highjack.sqlite"))
}

func integrationDB(t *testing.T) *Store {
	t.Helper()
	store := integrationDBUnmigrated(t)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if _, err := store.Migrate(ctx, "../../migrations"); err != nil {
		t.Fatalf("migrate test database: %v", err)
	}
	return store
}

func TestMigrationsApplyIdempotently(t *testing.T) {
	store := integrationDBUnmigrated(t)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var tables int
	if err := store.db.QueryRowContext(ctx, `SELECT count(*) FROM sqlite_schema WHERE type = 'table'`).Scan(&tables); err != nil {
		t.Fatalf("count tables: %v", err)
	}
	if tables != 0 {
		t.Fatalf("expected an empty database, found %d table(s)", tables)
	}

	first, err := store.Migrate(ctx, "../../migrations")
	if err != nil {
		t.Fatalf("first migrate: %v", err)
	}
	files, err := LoadMigrations("../../migrations")
	if err != nil {
		t.Fatal(err)
	}
	if len(first) == 0 || len(first) != len(files) {
		t.Fatalf("applied %v, want all %d migrations", first, len(files))
	}

	second, err := store.Migrate(ctx, "../../migrations")
	if err != nil {
		t.Fatalf("second migrate: %v", err)
	}
	if len(second) != 0 {
		t.Fatalf("migrations must be idempotent; re-applied %v", second)
	}
	if err := store.CheckSchema(ctx); err != nil {
		t.Fatal(err)
	}
}

func TestForeignKeysRejectOrphanEvents(t *testing.T) {
	store := integrationDB(t)
	_, err := store.db.ExecContext(t.Context(),
		`INSERT INTO match_events (match_id, tick, seq, kind, payload) VALUES ('missing', 1, 0, 'probe', '{}')`)
	if err == nil {
		t.Fatal("SQLite accepted an event for a missing match")
	}
}
