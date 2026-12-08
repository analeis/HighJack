// Package diag is the server's self-diagnostics surface: a bounded in-memory
// log history, and the embedded HTML console that renders it alongside process
// metrics.
//
// It is not an observability platform. The process is a single instance, its
// stdout remains the durable log stream, and this package only keeps the recent
// window an operator needs while debugging a live table.
package diag

import (
	"context"
	"log/slog"
	"sort"
	"strings"
	"sync"
	"time"
)

// LogEntry is one captured record, already flattened to text.
type LogEntry struct {
	Time    time.Time         `json:"time"`
	Level   string            `json:"level"`
	Message string            `json:"message"`
	Attrs   map[string]string `json:"attrs,omitempty"`
}

// AttrList renders attributes as sorted key=value strings for templates.
func (e LogEntry) AttrList() []string {
	keys := make([]string, 0, len(e.Attrs))
	for k := range e.Attrs {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	out := make([]string, 0, len(keys))
	for _, k := range keys {
		out = append(out, k+"="+e.Attrs[k])
	}
	return out
}

func (e LogEntry) level() slog.Level {
	var l slog.Level
	_ = l.UnmarshalText([]byte(e.Level))
	return l
}

// LogRing keeps the most recent records and fans new ones out to live tail
// subscribers. It is bounded and loses old entries on purpose.
type LogRing struct {
	mu      sync.Mutex
	entries []LogEntry
	max     int
	subs    map[int]chan LogEntry
	next    int
}

func NewLogRing(max int) *LogRing {
	if max <= 0 {
		max = 500
	}
	return &LogRing{max: max, subs: make(map[int]chan LogEntry)}
}

func (r *LogRing) append(e LogEntry) {
	r.mu.Lock()
	if len(r.entries) < r.max {
		r.entries = append(r.entries, e)
	} else {
		copy(r.entries, r.entries[1:])
		r.entries[len(r.entries)-1] = e
	}
	subs := make([]chan LogEntry, 0, len(r.subs))
	for _, ch := range r.subs {
		subs = append(subs, ch)
	}
	r.mu.Unlock()

	for _, ch := range subs {
		select {
		case ch <- e:
		default:
			// A slow reader misses entries rather than blocking the server.
		}
	}
}

// Entries returns matching records oldest-first, capped at limit. minLevel is
// inclusive; query matches the message or any attribute text, case-insensitively.
func (r *LogRing) Entries(minLevel slog.Level, query string, limit int) []LogEntry {
	if limit <= 0 || limit > r.max {
		limit = r.max
	}
	q := strings.ToLower(strings.TrimSpace(query))

	r.mu.Lock()
	defer r.mu.Unlock()

	out := make([]LogEntry, 0, limit)
	for i := len(r.entries) - 1; i >= 0 && len(out) < limit; i-- {
		e := r.entries[i]
		if e.level() < minLevel {
			continue
		}
		if q != "" && !entryMatches(e, q) {
			continue
		}
		out = append(out, e)
	}
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	return out
}

func entryMatches(e LogEntry, query string) bool {
	if strings.Contains(strings.ToLower(e.Message), query) {
		return true
	}
	for k, v := range e.Attrs {
		if strings.Contains(strings.ToLower(k), query) || strings.Contains(strings.ToLower(v), query) {
			return true
		}
	}
	return false
}

// Subscribe returns a buffered channel of new entries and an unsubscribe
// function. The channel is never closed: a subscriber stops by unsubscribing
// and letting it be collected, which cannot race an in-flight send.
func (r *LogRing) Subscribe() (<-chan LogEntry, func()) {
	r.mu.Lock()
	defer r.mu.Unlock()
	id := r.next
	r.next++
	ch := make(chan LogEntry, 64)
	r.subs[id] = ch
	return ch, func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		delete(r.subs, id)
	}
}

// Handler wraps inner so records are both emitted normally and captured here.
func (r *LogRing) Handler(inner slog.Handler) slog.Handler {
	if r == nil {
		return inner
	}
	return &ringHandler{inner: inner, ring: r}
}

type storedAttr struct {
	groups []string
	attr   slog.Attr
}

type ringHandler struct {
	inner  slog.Handler
	ring   *LogRing
	attrs  []storedAttr
	groups []string
}

func (h *ringHandler) Enabled(ctx context.Context, level slog.Level) bool {
	return h.inner.Enabled(ctx, level)
}

func (h *ringHandler) Handle(ctx context.Context, rec slog.Record) error {
	entry := LogEntry{
		Time:    rec.Time,
		Level:   rec.Level.String(),
		Message: rec.Message,
		Attrs:   map[string]string{},
	}
	var add func([]string, slog.Attr)
	add = func(prefix []string, a slog.Attr) {
		if a.Equal(slog.Attr{}) {
			return
		}
		v := a.Value.Resolve()
		if v.Kind() == slog.KindGroup {
			for _, child := range v.Group() {
				add(append(prefix, a.Key), child)
			}
			return
		}
		key := a.Key
		if len(prefix) > 0 {
			key = strings.Join(append(prefix, key), ".")
		}
		if sensitive(key) {
			entry.Attrs[key] = "[redacted]"
			return
		}
		entry.Attrs[key] = v.String()
	}
	for _, sa := range h.attrs {
		add(sa.groups, sa.attr)
	}
	rec.Attrs(func(a slog.Attr) bool {
		add(h.groups, a)
		return true
	})
	if len(entry.Attrs) == 0 {
		entry.Attrs = nil
	}
	h.ring.append(entry)
	return h.inner.Handle(ctx, rec)
}

func (h *ringHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	stored := make([]storedAttr, 0, len(h.attrs)+len(attrs))
	stored = append(stored, h.attrs...)
	for _, a := range attrs {
		stored = append(stored, storedAttr{groups: append([]string{}, h.groups...), attr: a})
	}
	return &ringHandler{
		inner:  h.inner.WithAttrs(attrs),
		ring:   h.ring,
		attrs:  stored,
		groups: h.groups,
	}
}

func (h *ringHandler) WithGroup(name string) slog.Handler {
	return &ringHandler{
		inner:  h.inner.WithGroup(name),
		ring:   h.ring,
		attrs:  h.attrs,
		groups: append(append([]string{}, h.groups...), name),
	}
}

func sensitive(key string) bool {
	k := strings.ToLower(key)
	for _, word := range []string{"token", "authorization", "cookie", "secret", "password", "api_key", "apikey"} {
		if strings.Contains(k, word) {
			return true
		}
	}
	return false
}
