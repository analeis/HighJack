package diag

import (
	"io"
	"log/slog"
	"testing"
	"time"
)

func testLogger(ring *LogRing) *slog.Logger {
	return slog.New(ring.Handler(slog.NewJSONHandler(io.Discard, nil)))
}

func TestRingKeepsABoundedWindow(t *testing.T) {
	ring := NewLogRing(3)
	logger := testLogger(ring)
	for _, msg := range []string{"one", "two", "three", "four", "five"} {
		logger.Info(msg)
	}

	entries := ring.Entries(slog.LevelInfo, "", 10)
	if len(entries) != 3 {
		t.Fatalf("entries = %d, want the 3-entry window", len(entries))
	}
	if entries[0].Message != "three" || entries[2].Message != "five" {
		t.Fatalf("window = %q..%q, want three..five", entries[0].Message, entries[2].Message)
	}
}

func TestRingFiltersByLevelAndQuery(t *testing.T) {
	ring := NewLogRing(10)
	logger := testLogger(ring)
	logger.Debug("quiet detail")
	logger.Info("match created", "matchId", "m_123")
	logger.Error("database unreachable", "attempt", 2)

	if got := ring.Entries(slog.LevelInfo, "", 10); len(got) != 2 {
		t.Fatalf("info+ entries = %d, want 2", len(got))
	}
	if got := ring.Entries(slog.LevelInfo, "m_123", 10); len(got) != 1 || got[0].Message != "match created" {
		t.Fatalf("query by attribute = %v, want the match line", got)
	}
	if got := ring.Entries(slog.LevelError, "", 10); len(got) != 1 || got[0].Level != "ERROR" {
		t.Fatalf("error entries = %v, want one ERROR", got)
	}
}

func TestRingRedactsSensitiveAttributes(t *testing.T) {
	ring := NewLogRing(10)
	logger := testLogger(ring)
	logger.Info("join", "player", "Ace", "token", "supersecret", "Authorization", "Bearer x")

	entries := ring.Entries(slog.LevelInfo, "", 10)
	if len(entries) != 1 {
		t.Fatalf("entries = %d, want 1", len(entries))
	}
	attrs := entries[0].Attrs
	if attrs["token"] != "[redacted]" || attrs["Authorization"] != "[redacted]" {
		t.Fatalf("attrs = %v, want the credentials redacted", attrs)
	}
	if attrs["player"] != "Ace" {
		t.Fatalf("player = %q, want Ace", attrs["player"])
	}
}

func TestRingCarriesAttrsAndGroups(t *testing.T) {
	ring := NewLogRing(10)
	logger := testLogger(ring).With("requestId", "r_1")
	logger.WithGroup("turn").Info("rolled", "seat", 2)

	entries := ring.Entries(slog.LevelInfo, "", 10)
	if len(entries) != 1 {
		t.Fatalf("entries = %d, want 1", len(entries))
	}
	if entries[0].Attrs["requestId"] != "r_1" {
		t.Fatalf("requestId = %q, want r_1", entries[0].Attrs["requestId"])
	}
	if entries[0].Attrs["turn.seat"] != "2" {
		t.Fatalf("grouped attr = %q, want turn.seat=2", entries[0].Attrs["turn.seat"])
	}
}

func TestSubscribeReceivesNewEntries(t *testing.T) {
	ring := NewLogRing(10)
	ch, unsubscribe := ring.Subscribe()
	defer unsubscribe()

	testLogger(ring).Info("live")

	select {
	case entry := <-ch:
		if entry.Message != "live" {
			t.Fatalf("entry = %q, want live", entry.Message)
		}
	case <-time.After(time.Second):
		t.Fatal("subscriber received nothing")
	}
}
