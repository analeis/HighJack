package diag

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/analeis/highjack/server/internal/match"
	"github.com/analeis/highjack/server/internal/metrics"
)

type fakeMatches struct {
	summaries []match.MatchSummary
}

func (f fakeMatches) Len() int                        { return len(f.summaries) }
func (f fakeMatches) Summaries() []match.MatchSummary { return f.summaries }

func newTestUI(t *testing.T, token string) (http.Handler, *metrics.Registry, *LogRing) {
	t.Helper()
	reg := metrics.New()
	ring := NewLogRing(10)
	ui, err := NewUI(Deps{
		Metrics:      reg,
		Logs:         ring,
		Matches:      fakeMatches{summaries: []match.MatchSummary{{ID: "m_test", Phase: "playing", Round: 2, Players: 3, ActivePlayers: 2, TurnSeat: 1, TurnPhase: "await_roll"}}},
		DatabasePath: "/tmp/highjack-test.sqlite",
		Version:      "0.3.0",
		Commit:       "abcdef1234567890",
		Token:        token,
		Started:      time.Now().Add(-time.Minute),
	})
	if err != nil {
		t.Fatalf("NewUI: %v", err)
	}
	return ui, reg, ring
}

func do(ui http.Handler, req *http.Request) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	ui.ServeHTTP(rec, req)
	return rec
}

func authed(method, target string) *http.Request {
	req := httptest.NewRequest(method, target, nil)
	req.SetBasicAuth("admin", "test-token")
	return req
}

func TestRequiresBasicAuth(t *testing.T) {
	ui, _, _ := newTestUI(t, "test-token")

	rec := do(ui, httptest.NewRequest(http.MethodGet, "/_diag/", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rec.Code)
	}
	if rec.Header().Get("WWW-Authenticate") == "" {
		t.Fatal("a 401 must advertise the Basic realm")
	}

	req := httptest.NewRequest(http.MethodGet, "/_diag/", nil)
	req.SetBasicAuth("admin", "wrong")
	if rec := do(ui, req); rec.Code != http.StatusUnauthorized {
		t.Fatalf("wrong password status = %d, want 401", rec.Code)
	}

	if rec := do(ui, authed(http.MethodGet, "/_diag/")); rec.Code != http.StatusOK {
		t.Fatalf("authorized status = %d, want 200", rec.Code)
	}
}

func TestNoTokenMeansNoSurface(t *testing.T) {
	ui, _, _ := newTestUI(t, "")
	if rec := do(ui, httptest.NewRequest(http.MethodGet, "/_diag/", nil)); rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404 when the console is disabled", rec.Code)
	}
}

func TestOverviewRendersMetricsAndMatches(t *testing.T) {
	ui, reg, _ := newTestUI(t, "test-token")
	reg.Inc("http.requests")
	reg.Observe("http.duration_ms", 7)

	rec := do(ui, authed(http.MethodGet, "/_diag/"))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	body := rec.Body.String()
	for _, want := range []string{"http.requests", "http.duration_ms", "m_test", "0.3.0", "abcdef12"} {
		if !strings.Contains(body, want) {
			t.Fatalf("overview missing %q", want)
		}
	}
}

func TestMetricsJSON(t *testing.T) {
	ui, reg, _ := newTestUI(t, "test-token")
	reg.Add("ws.actions", 3)

	rec := do(ui, authed(http.MethodGet, "/_diag/metrics.json"))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	var snapshot metrics.Snapshot
	if err := json.Unmarshal(rec.Body.Bytes(), &snapshot); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if snapshot.Counters["ws.actions"] != 3 {
		t.Fatalf("ws.actions = %d, want 3", snapshot.Counters["ws.actions"])
	}
}

func TestLogsPageJSONAndStream(t *testing.T) {
	ui, _, ring := newTestUI(t, "test-token")
	testLogger(ring).Info("table opened", "matchId", "m_1")

	rec := do(ui, authed(http.MethodGet, "/_diag/logs?level=info&q=table"))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "table opened") {
		t.Fatalf("logs page = %d, body lacks the entry", rec.Code)
	}

	rec = do(ui, authed(http.MethodGet, "/_diag/logs.json"))
	var entries []LogEntry
	if err := json.Unmarshal(rec.Body.Bytes(), &entries); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(entries) != 1 || entries[0].Message != "table opened" {
		t.Fatalf("entries = %v, want the one captured line", entries)
	}

	// The stream sends history, flushes, then returns on a done context.
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	req := authed(http.MethodGet, "/_diag/logs/stream").WithContext(ctx)
	rec = do(ui, req)
	if !strings.Contains(rec.Body.String(), "data: ") || !strings.Contains(rec.Body.String(), "table opened") {
		t.Fatalf("stream body = %q, want the history frame", rec.Body.String())
	}
}

func TestStaticAssets(t *testing.T) {
	ui, _, _ := newTestUI(t, "test-token")
	for _, tc := range []struct{ path, wantType string }{
		{"/_diag/static/app.css", "text/css"},
		{"/_diag/static/app.js", "text/javascript"},
	} {
		rec := do(ui, authed(http.MethodGet, tc.path))
		if rec.Code != http.StatusOK {
			t.Fatalf("%s status = %d, want 200", tc.path, rec.Code)
		}
		if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, tc.wantType) {
			t.Fatalf("%s content type = %q, want %s", tc.path, ct, tc.wantType)
		}
		if _, err := io.ReadAll(rec.Body); err != nil {
			t.Fatalf("%s body: %v", tc.path, err)
		}
	}
}

func TestSecurityHeaders(t *testing.T) {
	ui, _, _ := newTestUI(t, "test-token")
	rec := do(ui, authed(http.MethodGet, "/_diag/"))
	if rec.Header().Get("X-Robots-Tag") != "noindex, nofollow" {
		t.Fatalf("X-Robots-Tag = %q", rec.Header().Get("X-Robots-Tag"))
	}
	if !strings.Contains(rec.Header().Get("Content-Security-Policy"), "default-src 'self'") {
		t.Fatalf("CSP = %q", rec.Header().Get("Content-Security-Policy"))
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("Cache-Control = %q", rec.Header().Get("Cache-Control"))
	}
}
