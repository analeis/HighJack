package metrics

import "testing"

func TestCountersGaugesAndTimings(t *testing.T) {
	r := New()
	r.Inc("http.requests")
	r.Inc("http.requests")
	r.Add("http.requests", 3)
	r.Set("matches.live", 2)
	r.Observe("http.duration_ms", 4)
	r.Observe("http.duration_ms", 9)

	s := r.Snapshot()
	if got := s.Counters["http.requests"]; got != 5 {
		t.Fatalf("http.requests = %d, want 5", got)
	}
	if got := s.Gauges["matches.live"]; got != 2 {
		t.Fatalf("matches.live = %d, want 2", got)
	}
	timing := s.Timings["http.duration_ms"]
	if timing.Count != 2 || timing.SumMs != 13 || timing.MaxMs != 9 {
		t.Fatalf("timing = %+v, want count 2 sum 13 max 9", timing)
	}
}

func TestSnapshotIsACopy(t *testing.T) {
	r := New()
	r.Inc("a")
	s := r.Snapshot()
	r.Inc("a")
	if s.Counters["a"] != 1 {
		t.Fatal("a snapshot must not change when the registry does")
	}
}

func TestNilRegistryIsUsable(t *testing.T) {
	var r *Registry
	r.Inc("a")
	r.Set("b", 1)
	r.Observe("c", 2)
	if len(r.Snapshot().Counters) != 0 {
		t.Fatal("a nil registry must report nothing")
	}
}
