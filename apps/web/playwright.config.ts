import { defineConfig, devices } from '@playwright/test';

/**
 * Browser verification for the HighJack website.
 * Serves the production build (astro preview) and runs route, navigation,
 * console-error, responsive, and accessibility checks.
 *
 * The ports default to the release layout but can be moved for local runs
 * (for example when another project already owns 8080). The game spec reads
 * the same variables, so the server, the client and the assertions stay on
 * one configuration.
 */
const WEB_PORT = process.env.HIGHJACK_E2E_WEB_PORT ?? '4321';
const GAME_PORT = process.env.HIGHJACK_E2E_GAME_PORT ?? '5173';
const SERVER_PORT = process.env.HIGHJACK_E2E_SERVER_PORT ?? '8080';
const origin = (port: string) => `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: origin(WEB_PORT),
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'chromium-mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    // Astro 7 `preview` always daemonizes: the spawned process exits
    // immediately after launching a background server, which Playwright
    // reports as "webServer exited early". A stale daemon (or its lock
    // file) from a previous run breaks subsequent runs the same way.
    // So: stop any stale daemon first (best effort, silent), start a fresh
    // one serving the just-built dist, then block on `tail -f /dev/null`
    // (portable, unlike `sleep infinity`) so Playwright has a foreground
    // process to manage while it polls the URL. The leftover daemon is
    // stopped by the next run's first step; steady state never exceeds one.
    {
      command: `bun run preview stop >/dev/null 2>&1; bun run preview --host 127.0.0.1 --port ${WEB_PORT}; tail -f /dev/null`,
      url: origin(WEB_PORT),
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    // The game client is verified against its production build, served by
    // the same `vite preview` the release ships. It is a second origin from
    // the website, so the Go server below is told to accept it.
    {
      command: `cd ../game && bun run preview --host 127.0.0.1 --port ${GAME_PORT} --strictPort; tail -f /dev/null`,
      url: origin(GAME_PORT),
      // See the note above: a stale preview is worse than a slow start.
      reuseExistingServer: false,
      timeout: 60_000,
    },
    // The real Go server backs the game UI: the same binary the release
    // ships, on the port the client targets in development. No gameplay
    // path is mocked.
    {
      // Run from the repository root: `go run` resolves the package path
      // against the working directory, not the config file.
      //
      // The binary is built by the repository's own build script rather than
      // by `go run`, so the server under test is built the way the release
      // builds it — with its version and commit linked in. `go run` leaves
      // both unset, so the server reports "dev" and "unknown" and cannot
      // identify itself.
      command: [
        'cd ../.. && CGO_ENABLED=0 ./scripts/build-server.sh || exit 1',
        'db_dir=$(mktemp -d) || exit 1',
        `trap 'rm -f "$db_dir/highjack.sqlite" "$db_dir/highjack.sqlite-journal"; rmdir "$db_dir"' EXIT`,
        "trap 'exit 0' TERM",
        'HIGHJACK_DATABASE_PATH="$db_dir/highjack.sqlite" ./bin/highjack-server',
      ].join('\n'),
      url: `${origin(SERVER_PORT)}/ready`,
      // The game server is the oracle for every assertion in the game suite. A
      // A process left over from an earlier build answers /ready happily
      // while running entirely different rules, so a green run would certify
      // nothing. Always start a fresh one.
      reuseExistingServer: false,
      timeout: 120_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 12_000 },
      env: {
        HIGHJACK_ENV: 'test',
        HIGHJACK_ADDR: `127.0.0.1:${SERVER_PORT}`,
        HIGHJACK_DATABASE_URL: '',
        HIGHJACK_MIGRATIONS_DIR: 'server/migrations',
        HIGHJACK_LOG_LEVEL: 'warn',
        // The game client runs on a different origin (Vite preview port),
        // so the lobby accepts those origins explicitly.
        HIGHJACK_ALLOWED_ORIGINS: `${origin(GAME_PORT)},http://localhost:${GAME_PORT}`,
      },
    },
  ],
});
