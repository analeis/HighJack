// Package config loads and validates server configuration from the
// environment. Configuration is read once at startup; there is no global
// mutable state and no hidden reads — main wires the resulting struct
// explicitly into every component that needs it.
package config

import (
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

// Env names the deployment environment.
type Env string

const (
	EnvDevelopment Env = "development"
	EnvProduction  Env = "production"
	EnvTest        Env = "test"
)

// Config is the fully-resolved server configuration.
type Config struct {
	Env          Env
	Addr         string
	DatabasePath string // empty disables persistence
	LogLevel     string

	ReadHeaderTimeout time.Duration
	ReadTimeout       time.Duration
	WriteTimeout      time.Duration
	IdleTimeout       time.Duration
	ShutdownTimeout   time.Duration

	// HeartbeatMs is advertised to realtime clients in `welcome`.
	HeartbeatMs int

	// AllowedOrigins are the browser origins permitted to call the HTTP
	// lobby and open a WebSocket. Empty means "same origin only", which is
	// the right default when the API is served behind one host.
	AllowedOrigins []string

	// MatchIdleTTL is how long a match with no connected client is kept before
	// it is evicted.
	//
	// The registry holds every live match, and `POST /matches` is unauthenticated
	// and unrated, so without eviction an unauthenticated caller can fill the
	// registry and keep it full: the bound turns a rate limit into a permanent
	// refusal, and the lobby stops working for the life of the process.
	//
	// A match with a connected client is never evicted, however long it sits, so
	// a slow game cannot be reclaimed out from under its players.
	MatchIdleTTL time.Duration

	// LobbyRateLimit is how many lobby requests one client address may make per
	// LobbyRateWindow. Zero disables the limit.
	//
	// The lobby creates a board and a durable row per match, and a seat and a
	// transaction per player, on an unauthenticated path. The WebSocket
	// transport already rate-limits actions; the HTTP surface did not.
	LobbyRateLimit int

	// LobbyRateWindow is the sliding window the lobby rate limit applies over.
	LobbyRateWindow time.Duration

	// DiagnosticsToken is the Basic-auth password for the /_diag/ console.
	// Empty disables the console: the route is not mounted at all, so it
	// answers 404 rather than advertising an unauthenticated surface.
	DiagnosticsToken string
}

// Load resolves configuration from environment variables with sane,
// documented defaults.
//
//	HIGHJACK_ENV            development | production | test   (default development)
//	HIGHJACK_ADDR           listen address                    (default :$PORT, else :8080)
//	HIGHJACK_DATABASE_PATH  SQLite file path                  (default "" = disabled)
//	HIGHJACK_LOG_LEVEL      debug|info|warn|error             (default info)
//	HIGHJACK_DIAGNOSTICS_TOKEN  Basic-auth password for /_diag/ (default "" = off)
func Load() (*Config, error) {
	if strings.TrimSpace(os.Getenv("HIGHJACK_DATABASE_URL")) != "" {
		return nil, fmt.Errorf("config: HIGHJACK_DATABASE_URL is no longer supported; preserve/export your PostgreSQL data, unset it, and set HIGHJACK_DATABASE_PATH to a SQLite file")
	}
	cfg := &Config{
		Env:               Env(getenv("HIGHJACK_ENV", string(EnvDevelopment))),
		Addr:              getenv("HIGHJACK_ADDR", defaultAddr()),
		DatabasePath:      strings.TrimSpace(os.Getenv("HIGHJACK_DATABASE_PATH")),
		LogLevel:          getenv("HIGHJACK_LOG_LEVEL", "info"),
		DiagnosticsToken:  strings.TrimSpace(os.Getenv("HIGHJACK_DIAGNOSTICS_TOKEN")),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       120 * time.Second,
		ShutdownTimeout:   10 * time.Second,
		HeartbeatMs:       30_000,
		MatchIdleTTL:      time.Hour,
		LobbyRateLimit:    60,
		LobbyRateWindow:   time.Minute,
	}
	if raw := strings.TrimSpace(os.Getenv("HIGHJACK_ALLOWED_ORIGINS")); raw != "" {
		for _, origin := range strings.Split(raw, ",") {
			if o := strings.TrimSpace(origin); o != "" {
				cfg.AllowedOrigins = append(cfg.AllowedOrigins, o)
			}
		}
	}
	if raw := strings.TrimSpace(os.Getenv("HIGHJACK_MATCH_IDLE_TTL")); raw != "" {
		d, err := time.ParseDuration(raw)
		if err != nil {
			return nil, fmt.Errorf("config: HIGHJACK_MATCH_IDLE_TTL %q is not a duration: %w", raw, err)
		}
		cfg.MatchIdleTTL = d
	}
	if raw := strings.TrimSpace(os.Getenv("HIGHJACK_LOBBY_RATE_WINDOW")); raw != "" {
		d, err := time.ParseDuration(raw)
		if err != nil {
			return nil, fmt.Errorf("config: HIGHJACK_LOBBY_RATE_WINDOW %q is not a duration: %w", raw, err)
		}
		cfg.LobbyRateWindow = d
	}
	if raw := strings.TrimSpace(os.Getenv("HIGHJACK_LOBBY_RATE_LIMIT")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("config: HIGHJACK_LOBBY_RATE_LIMIT %q is not an integer: %w", raw, err)
		}
		cfg.LobbyRateLimit = n
	}
	if err := cfg.Validate(); err != nil {
		return nil, err
	}
	return cfg, nil
}

// Validate checks semantic correctness of the resolved configuration.
func (c *Config) Validate() error {
	switch c.Env {
	case EnvDevelopment, EnvProduction, EnvTest:
	default:
		return fmt.Errorf("config: HIGHJACK_ENV %q is not one of development|production|test", c.Env)
	}
	if _, _, err := net.SplitHostPort(c.Addr); err != nil {
		return fmt.Errorf("config: HIGHJACK_ADDR %q is not a valid host:port", c.Addr)
	}
	if c.ShutdownTimeout <= 0 {
		return fmt.Errorf("config: shutdown timeout must be positive")
	}
	if c.HeartbeatMs < 0 {
		return fmt.Errorf("config: heartbeat must not be negative")
	}
	if c.MatchIdleTTL < 0 {
		return fmt.Errorf("config: match idle TTL must not be negative")
	}
	if c.LobbyRateLimit < 0 {
		return fmt.Errorf("config: lobby rate limit must not be negative")
	}
	if c.LobbyRateWindow <= 0 {
		return fmt.Errorf("config: lobby rate window must be positive")
	}
	for _, origin := range c.AllowedOrigins {
		u, err := url.Parse(origin)
		if err != nil || u.Scheme == "" || u.Host == "" {
			return fmt.Errorf("config: HIGHJACK_ALLOWED_ORIGINS entry %q is not an origin", origin)
		}
		if u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
			return fmt.Errorf("config: HIGHJACK_ALLOWED_ORIGINS entry %q must be scheme://host only", origin)
		}
	}
	return nil
}

// DevMode reports whether non-production behavior (verbose errors, relaxed
// CORS for local frontends) is allowed.
func (c *Config) DevMode() bool { return c.Env != EnvProduction }

// defaultAddr is the listen address when HIGHJACK_ADDR is unset.
//
// Render (and several other platforms) inject the port to bind as PORT and
// expect the process to listen on every interface. Honouring it here means a
// deployment needs no address configuration at all, while a developer running
// the binary locally still gets the familiar :8080.
func defaultAddr() string {
	if port := strings.TrimSpace(os.Getenv("PORT")); port != "" {
		return ":" + port
	}
	return ":8080"
}

func getenv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}
