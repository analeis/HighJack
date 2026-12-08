package game

import "fmt"

// Player identity allowlists.
//
// Icon and color are stable ids, never free text: the server validates them so
// no arbitrary string can reach a renderer, and the client maps each id to a
// mark and a hue. The sets are deliberately small; identity is a table signal,
// not an avatar system.
var (
	PlayerIcons  = []string{"chip", "dice", "card", "crown", "bolt", "rise"}
	PlayerColors = []string{"brass", "violet", "baize", "oxblood", "azure", "rose"}
)

func containsChoice(allowed []string, value string) bool {
	for _, a := range allowed {
		if a == value {
			return true
		}
	}
	return false
}

// DefaultPlayerIcon assigns a distinct starting mark by seat.
func DefaultPlayerIcon(seat Seat) string {
	return PlayerIcons[int(seat)%len(PlayerIcons)]
}

// DefaultPlayerColor assigns a distinct starting hue by seat.
func DefaultPlayerColor(seat Seat) string {
	return PlayerColors[int(seat)%len(PlayerColors)]
}

// validatePlayerIdentity checks the allowlisted presentation fields.
func validatePlayerIdentity(icon, color string) error {
	if !containsChoice(PlayerIcons, icon) {
		return fmt.Errorf("%w: unknown icon %q", ErrInvalidProfile, icon)
	}
	if !containsChoice(PlayerColors, color) {
		return fmt.Errorf("%w: unknown color %q", ErrInvalidProfile, color)
	}
	return nil
}
