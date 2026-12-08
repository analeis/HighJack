package diag

import (
	"crypto/subtle"
	"embed"
	"encoding/json"
	"fmt"
	"html/template"
	"log/slog"
	"net"
	"net/http"
	"os"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/analeis/highjack/server/internal/match"
	"github.com/analeis/highjack/server/internal/metrics"
)

//go:embed templates/*.gotmpl static/*.css static/*.js
var assets embed.FS

// MatchSource is the slice of the match registry the console reports on.
type MatchSource interface {
	Len() int
	Summaries() []match.MatchSummary
}

// Deps are the console's explicit dependencies. Nothing is read from globals.
type Deps struct {
	Metrics      *metrics.Registry
	Logs         *LogRing
	Matches      MatchSource
	DatabasePath string
	Version      string
	Commit       string
	// Token is the Basic-auth password. Empty disables the console entirely.
	Token string
	// User defaults to "admin".
	User    string
	Started time.Time
}

// UI serves the diagnostics console under /_diag/.
type UI struct {
	deps     Deps
	tmpl     *template.Template
	limiter  *match.RateLimiter
	basePath string
}

// NewUI parses the embedded templates and returns the console handler. With no
// token it returns a handler that answers 404, so an unconfigured deployment
// does not advertise the surface.
func NewUI(deps Deps) (http.Handler, error) {
	if strings.TrimSpace(deps.Token) == "" {
		return http.NotFoundHandler(), nil
	}
	if deps.User == "" {
		deps.User = "admin"
	}
	if deps.Started.IsZero() {
		deps.Started = time.Now()
	}
	tmpl, err := template.New("").Funcs(template.FuncMap{
		"avg": func(sum, count int64) string {
			if count == 0 {
				return "0"
			}
			return strconv.FormatFloat(float64(sum)/float64(count), 'f', 1, 64)
		},
		"bytes": humanBytes,
		"clock": func(t time.Time) string { return t.Format("15:04:05.000") },
	}).ParseFS(assets, "templates/*.gotmpl")
	if err != nil {
		return nil, fmt.Errorf("diag: parse templates: %w", err)
	}
	return &UI{
		deps:     deps,
		tmpl:     tmpl,
		limiter:  match.NewRateLimiter(120, time.Minute),
		basePath: "/_diag",
	}, nil
}

func (u *UI) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("X-Robots-Tag", "noindex, nofollow")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Content-Security-Policy",
		"default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")

	if !u.authorized(r) {
		h.Set("WWW-Authenticate", `Basic realm="HighJack diagnostics", charset="UTF-8"`)
		http.Error(w, "authentication required", http.StatusUnauthorized)
		return
	}
	if !u.limiter.Allow(clientIP(r)) {
		http.Error(w, "too many requests", http.StatusTooManyRequests)
		return
	}

	switch {
	case r.URL.Path == u.basePath || r.URL.Path == u.basePath+"/":
		u.handleOverview(w, r)
	case r.URL.Path == u.basePath+"/matches":
		u.handleMatches(w, r)
	case r.URL.Path == u.basePath+"/logs":
		u.handleLogs(w, r)
	case r.URL.Path == u.basePath+"/metrics.json":
		u.handleMetricsJSON(w)
	case r.URL.Path == u.basePath+"/logs.json":
		u.handleLogsJSON(w, r)
	case r.URL.Path == u.basePath+"/logs/stream":
		u.handleLogStream(w, r)
	case r.URL.Path == u.basePath+"/static/app.css":
		u.serveStatic(w, "static/app.css", "text/css; charset=utf-8")
	case r.URL.Path == u.basePath+"/static/app.js":
		u.serveStatic(w, "static/app.js", "text/javascript; charset=utf-8")
	default:
		http.NotFound(w, r)
	}
}

func (u *UI) authorized(r *http.Request) bool {
	user, pass, ok := r.BasicAuth()
	if !ok {
		return false
	}
	// Both comparisons always run: a short-circuit would make a correct user
	// with a wrong password measurably different from a wrong user.
	userOK := subtle.ConstantTimeCompare([]byte(user), []byte(u.deps.User)) == 1
	passOK := subtle.ConstantTimeCompare([]byte(pass), []byte(u.deps.Token)) == 1
	return userOK && passOK
}

type pageData struct {
	Title        string
	Tab          string
	BasePath     string
	Version      string
	Commit       string
	GoVersion    string
	Uptime       string
	Started      time.Time
	Metrics      metrics.Snapshot
	Matches      []match.MatchSummary
	MatchCount   int
	Logs         []LogEntry
	Level        string
	Query        string
	Database     string
	DatabaseSize int64
	Runtime      runtimeData
	CounterKeys  []string
	GaugeKeys    []string
	TimingKeys   []string
}

type runtimeData struct {
	Goroutines  int
	GOMAXPROCS  int
	GoVersion   string
	HeapAlloc   int64
	HeapSys     int64
	HeapObjects int64
	NumGC       uint32
}

func (u *UI) page(title, tab string, r *http.Request) pageData {
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	size := int64(0)
	if u.deps.DatabasePath != "" {
		if st, err := os.Stat(u.deps.DatabasePath); err == nil {
			size = st.Size()
		}
	}
	snapshot := u.deps.Metrics.Snapshot()
	var summaries []match.MatchSummary
	count := 0
	if u.deps.Matches != nil {
		summaries = u.deps.Matches.Summaries()
		count = u.deps.Matches.Len()
	}
	return pageData{
		Title:        title,
		Tab:          tab,
		BasePath:     u.basePath,
		Version:      u.deps.Version,
		Commit:       shortCommit(u.deps.Commit),
		GoVersion:    runtime.Version(),
		Uptime:       formatUptime(time.Since(u.deps.Started)),
		Started:      u.deps.Started,
		Metrics:      snapshot,
		Matches:      summaries,
		MatchCount:   count,
		Database:     u.deps.DatabasePath,
		DatabaseSize: size,
		CounterKeys:  metrics.SortedKeys(snapshot.Counters),
		GaugeKeys:    metrics.SortedKeys(snapshot.Gauges),
		TimingKeys:   metrics.SortedKeys(snapshot.Timings),
		Runtime: runtimeData{
			Goroutines:  runtime.NumGoroutine(),
			GOMAXPROCS:  runtime.GOMAXPROCS(0),
			GoVersion:   runtime.Version(),
			HeapAlloc:   int64(mem.HeapAlloc),
			HeapSys:     int64(mem.HeapSys),
			HeapObjects: int64(mem.HeapObjects),
			NumGC:       mem.NumGC,
		},
	}
}

func (u *UI) handleOverview(w http.ResponseWriter, r *http.Request) {
	u.render(w, "overview.html", u.page("Overview", "overview", r))
}

func (u *UI) handleMatches(w http.ResponseWriter, r *http.Request) {
	u.render(w, "matches.html", u.page("Matches", "matches", r))
}

func (u *UI) handleLogs(w http.ResponseWriter, r *http.Request) {
	if u.deps.Logs == nil {
		u.render(w, "logs.html", u.page("Logs", "logs", r))
		return
	}
	level, query := logFilter(r)
	data := u.page("Logs", "logs", r)
	data.Level = strings.ToLower(level.String())
	data.Query = query
	data.Logs = u.deps.Logs.Entries(level, query, 250)
	u.render(w, "logs.html", data)
}

func (u *UI) handleMetricsJSON(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(u.deps.Metrics.Snapshot())
}

func (u *UI) handleLogsJSON(w http.ResponseWriter, r *http.Request) {
	if u.deps.Logs == nil {
		http.Error(w, "logs disabled", http.StatusNotFound)
		return
	}
	level, query := logFilter(r)
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(u.deps.Logs.Entries(level, query, 500))
}

func (u *UI) handleLogStream(w http.ResponseWriter, r *http.Request) {
	if u.deps.Logs == nil {
		http.Error(w, "logs disabled", http.StatusNotFound)
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	level, query := logFilter(r)
	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)

	// Recent history first, then live entries, so opening the tail is useful
	// immediately rather than only after the next log line.
	for _, e := range u.deps.Logs.Entries(level, query, 50) {
		fmt.Fprintf(w, "data: %s\n\n", formatLogLine(e))
	}
	flusher.Flush()

	ch, unsubscribe := u.deps.Logs.Subscribe()
	defer unsubscribe()
	for {
		select {
		case <-r.Context().Done():
			return
		case e := <-ch:
			if !entryMatches(e, strings.ToLower(strings.TrimSpace(query))) || e.level() < level {
				continue
			}
			fmt.Fprintf(w, "data: %s\n\n", formatLogLine(e))
			flusher.Flush()
		}
	}
}

func (u *UI) serveStatic(w http.ResponseWriter, name, contentType string) {
	body, err := assets.ReadFile(name)
	if err != nil {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", contentType)
	_, _ = w.Write(body)
}

func (u *UI) render(w http.ResponseWriter, name string, data pageData) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	if err := u.tmpl.ExecuteTemplate(w, name, data); err != nil {
		// The header is already written; log through the request logger if
		// there is one, and leave the partial response.
		slog.Error("diag: render failed", "template", name, "error", err.Error())
	}
}

func logFilter(r *http.Request) (slog.Level, string) {
	level := slog.LevelInfo
	if raw := r.URL.Query().Get("level"); raw != "" {
		_ = level.UnmarshalText([]byte(raw))
	}
	return level, r.URL.Query().Get("q")
}

func formatLogLine(e LogEntry) string {
	line := fmt.Sprintf("%s %-5s %s", e.Time.Format("15:04:05.000"), e.Level, e.Message)
	if len(e.Attrs) > 0 {
		keys := metrics.SortedKeys(e.Attrs)
		for _, k := range keys {
			line += " " + k + "=" + e.Attrs[k]
		}
	}
	return strings.ReplaceAll(line, "\n", " ")
}

func clientIP(r *http.Request) string {
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}

func shortCommit(commit string) string {
	if len(commit) > 8 {
		return commit[:8]
	}
	return commit
}

func formatUptime(d time.Duration) string {
	if d < time.Minute {
		return d.Round(time.Second).String()
	}
	days := int(d.Hours()) / 24
	hours := int(d.Hours()) % 24
	minutes := int(d.Minutes()) % 60
	if days > 0 {
		return fmt.Sprintf("%dd %dh %dm", days, hours, minutes)
	}
	return fmt.Sprintf("%dh %dm", hours, minutes)
}

func humanBytes(n int64) string {
	const unit = 1024
	if n < unit {
		return fmt.Sprintf("%d B", n)
	}
	div, exp := int64(unit), 0
	for v := n / unit; v >= unit; v /= unit {
		div *= unit
		exp++
	}
	return fmt.Sprintf("%.1f %ciB", float64(n)/float64(div), "KMGTPE"[exp])
}
