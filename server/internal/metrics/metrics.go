// Package metrics is a small, dependency-free registry of process counters,
// gauges and timing observations.
//
// It is deliberately not a tracing system and not a Prometheus client: the
// diagnostics console is served by the same single process it describes, and
// the data it needs is cheap to keep in memory. Every method is nil-safe so a
// component can be instrumented unconditionally while the binary runs without
// diagnostics.
package metrics

import (
	"sort"
	"sync"
)

// Timing aggregates one named observation stream in milliseconds.
type Timing struct {
	Count int64 `json:"count"`
	SumMs int64 `json:"sumMs"`
	MaxMs int64 `json:"maxMs"`
}

// Snapshot is an immutable copy of the registry at one moment.
type Snapshot struct {
	Counters map[string]int64  `json:"counters"`
	Gauges   map[string]int64  `json:"gauges"`
	Timings  map[string]Timing `json:"timings"`
}

// Registry holds the numbers. One instance is created in main and passed
// explicitly to the components that report; there is no package-level state.
type Registry struct {
	mu       sync.Mutex
	counters map[string]int64
	gauges   map[string]int64
	timings  map[string]*Timing
}

func New() *Registry {
	return &Registry{
		counters: make(map[string]int64),
		gauges:   make(map[string]int64),
		timings:  make(map[string]*Timing),
	}
}

// Inc adds one to a counter.
func (r *Registry) Inc(name string) { r.Add(name, 1) }

// Add moves a counter by delta.
func (r *Registry) Add(name string, delta int64) {
	if r == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.counters[name] += delta
}

// Set assigns a gauge.
func (r *Registry) Set(name string, value int64) {
	if r == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.gauges[name] = value
}

// Observe records one millisecond value in a timing stream.
func (r *Registry) Observe(name string, ms int64) {
	if r == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	t := r.timings[name]
	if t == nil {
		t = &Timing{}
		r.timings[name] = t
	}
	t.Count++
	t.SumMs += ms
	if ms > t.MaxMs {
		t.MaxMs = ms
	}
}

// Snapshot copies the registry. Maps are sorted for stable output in JSON and
// in the HTML tables.
func (r *Registry) Snapshot() Snapshot {
	out := Snapshot{
		Counters: map[string]int64{},
		Gauges:   map[string]int64{},
		Timings:  map[string]Timing{},
	}
	if r == nil {
		return out
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	for k, v := range r.counters {
		out.Counters[k] = v
	}
	for k, v := range r.gauges {
		out.Gauges[k] = v
	}
	for k, v := range r.timings {
		out.Timings[k] = *v
	}
	return out
}

// SortedKeys returns map keys in order. Generic over the value so callers can
// use it for counters, gauges and timings alike.
func SortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}
