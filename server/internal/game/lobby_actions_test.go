package game

import (
	"strings"
	"testing"
)

// joinTwo seats two players without readying them, which is the state the
// lobby-identity and lobby-rules actions operate in.
func joinTwo(t *testing.T, e *Engine, state *GameState) ([]PlayerID, *GameState) {
	t.Helper()
	var ids []PlayerID
	for _, name := range []string{"Ace", "Bit"} {
		var events []Event
		state, events = mustApply(t, e, state, "", PlayerJoinAction{DisplayName: name})
		ids = append(ids, events[0].(*PlayerJoinedEvent).PlayerID)
	}
	return ids, state
}

func TestJoinAssignsDistinctIdentityDefaults(t *testing.T) {
	e, state := testEngine(t, DefaultConfig())
	ids, state := joinTwo(t, e, state)

	a := state.PlayerByID(ids[0])
	b := state.PlayerByID(ids[1])
	if a.Icon == "" || a.Color == "" || b.Icon == "" || b.Color == "" {
		t.Fatalf("identity defaults missing: %+v %+v", a, b)
	}
	if a.Icon == b.Icon || a.Color == b.Color {
		t.Fatalf("seats must start distinct: %q/%q vs %q/%q", a.Icon, a.Color, b.Icon, b.Color)
	}
}

func TestProfileChangesOwnIdentityOnly(t *testing.T) {
	e, state := testEngine(t, DefaultConfig())
	ids, state := joinTwo(t, e, state)
	otherBefore := *state.PlayerByID(ids[1])

	next, events := mustApply(t, e, state, ids[0], PlayerProfileAction{
		Name: "  Ace the Host  ", Icon: "crown", Color: "oxblood",
	})
	got := next.PlayerByID(ids[0])
	if got.Name != "Ace the Host" || got.Icon != "crown" || got.Color != "oxblood" {
		t.Fatalf("profile = %+v, want trimmed name and chosen identity", got)
	}
	ev, ok := events[0].(*PlayerProfileChangedEvent)
	if !ok || ev.Name != "Ace the Host" || ev.Icon != "crown" || ev.Color != "oxblood" {
		t.Fatalf("event = %#v, want the full new identity", events[0])
	}
	if other := next.PlayerByID(ids[1]); *other != otherBefore {
		t.Fatalf("another player changed: %+v -> %+v", otherBefore, other)
	}

	// A redundant change is rejected: accepted must mean changed.
	if _, _, err := e.Apply(next, ids[0], PlayerProfileAction{
		Name: "Ace the Host", Icon: "crown", Color: "oxblood",
	}); err == nil {
		t.Fatal("a no-op profile change must be rejected")
	}
}

func TestProfileRejectsInvalidIdentity(t *testing.T) {
	e, state := testEngine(t, DefaultConfig())
	ids, state := joinTwo(t, e, state)

	cases := []PlayerProfileAction{
		{Name: "", Icon: "chip", Color: "brass"},
		{Name: "Ace", Icon: "not-an-icon", Color: "brass"},
		{Name: "Ace", Icon: "chip", Color: "not-a-color"},
		{Name: strings.Repeat("a", MaxDisplayNameLen+1), Icon: "chip", Color: "brass"},
	}
	for _, action := range cases {
		if _, _, err := e.Apply(state, ids[0], action); err == nil {
			t.Fatalf("profile %+v must be rejected", action)
		}
	}
}

func TestProfileIsLobbyOnly(t *testing.T) {
	e, state := testEngine(t, DefaultConfig())
	ids, state := joinAndReady(t, e, state, "Ace", "Bit")
	state, _ = mustApply(t, e, state, ids[0], GameStartAction{})

	if _, _, err := e.Apply(state, ids[0], PlayerProfileAction{
		Name: "Ace", Icon: "crown", Color: "brass",
	}); err == nil {
		t.Fatal("profile must be rejected once the match has started")
	}
}

func TestHostConfiguresLobbyRules(t *testing.T) {
	e, state := testEngine(t, DefaultConfig())
	ids, state := joinTwo(t, e, state)
	state, _ = mustApply(t, e, state, ids[0], PlayerReadyAction{Ready: true})
	state, _ = mustApply(t, e, state, ids[1], PlayerReadyAction{Ready: true})

	nextCfg := DefaultConfig()
	nextCfg.StartingMoney = 777
	nextCfg.PlayerCount.Max = 4
	nextCfg.Trading.Enabled = true

	next, events := mustApply(t, e, state, ids[0], ConfigureMatchAction{Config: nextCfg})
	if got := len(next.Board.Spaces); got != len(nextCfg.Board.Spaces) {
		t.Fatalf("board spaces = %d, want %d", got, len(nextCfg.Board.Spaces))
	}
	for _, p := range next.Players {
		if p.Ready {
			t.Fatalf("player %s stayed ready across a rules change", p.Name)
		}
		if p.Money != nextCfg.StartingMoney {
			t.Fatalf("%s money = %d, want the new starting amount", p.Name, p.Money)
		}
		if p.Position != 0 {
			t.Fatalf("%s position = %d, want Start", p.Name, p.Position)
		}
	}
	ev, ok := events[0].(*MatchConfiguredEvent)
	if !ok || ev.PlayerID != ids[0] || ev.ConfigHash == "" {
		t.Fatalf("event = %#v, want the host and a hash", events[0])
	}
	if ev.Config.StartingMoney != 777 {
		t.Fatalf("event config starting money = %d: the log must be replayable", ev.Config.StartingMoney)
	}
}

func TestConfigureIsHostAndLobbyOnly(t *testing.T) {
	e, state := testEngine(t, DefaultConfig())
	ids, state := joinTwo(t, e, state)
	cfg := DefaultConfig()

	if _, _, err := e.Apply(state, ids[1], ConfigureMatchAction{Config: cfg}); err == nil {
		t.Fatal("a non-host must not change the rules")
	}

	state, _ = mustApply(t, e, state, ids[0], PlayerReadyAction{Ready: true})
	state, _ = mustApply(t, e, state, ids[1], PlayerReadyAction{Ready: true})
	state, _ = mustApply(t, e, state, ids[0], GameStartAction{})
	if _, _, err := e.Apply(state, ids[0], ConfigureMatchAction{Config: cfg}); err == nil {
		t.Fatal("rules must not change once the match has started")
	}
}

func TestConfigureRejectsImpossibleRules(t *testing.T) {
	e, state := testEngine(t, DefaultConfig())
	ids, state := joinTwo(t, e, state)

	tooSmall := DefaultConfig()
	tooSmall.PlayerCount.Max = 1
	if _, _, err := e.Apply(state, ids[0], ConfigureMatchAction{Config: tooSmall}); err == nil {
		t.Fatal("a player maximum below the seated roster must be rejected")
	}

	invalid := DefaultConfig()
	invalid.Victory.Type = "target_wealth"
	invalid.Victory.TargetWealth = 0
	if _, _, err := e.Apply(state, ids[0], ConfigureMatchAction{Config: invalid}); err == nil {
		t.Fatal("an invalid config must be rejected")
	}
}
