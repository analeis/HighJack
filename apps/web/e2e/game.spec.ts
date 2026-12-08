import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

/**
 * The release the repository is on, read from the VERSION file.
 *
 * The client states its version in the top bar; the build injects it from
 * VERSION, so the client's own badge is checked against the same file the
 * release process reads.
 */
const RELEASE_VERSION = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../VERSION'),
  'utf8',
).trim();

/**
 * Game client verification.
 *
 * These tests drive the real PixiJS + SolidJS client against the real Go
 * server over a real WebSocket and a real HTTP lobby. Nothing is mocked.
 */
const SERVER = `http://127.0.0.1:${process.env.HIGHJACK_E2E_SERVER_PORT ?? '8080'}`;
const GAME_URL = `http://127.0.0.1:${process.env.HIGHJACK_E2E_GAME_PORT ?? '5173'}`;

/** Opens the client, creates a table, and waits for the lobby. */
async function enterTable(page: Page, name: string): Promise<string> {
  await page.goto(GAME_URL, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Display name').fill(name);
  await page.getByRole('button', { name: /Create a table|Creating match/ }).click();
  await expect(page.getByRole('heading', { name: 'The table' })).toBeVisible({ timeout: 20_000 });
  return new URL(page.url()).searchParams.get('match') ?? '';
}

/** Opens a second client and joins an existing table by id. */
async function joinTable(page: Page, name: string, matchId: string): Promise<void> {
  await page.goto(GAME_URL, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Match id').fill(matchId);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'The table' })).toBeVisible({ timeout: 20_000 });
}

/** Readies one member. The label flips to "Not ready" afterwards. */
async function ready(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Ready', exact: true }).click();
}

/**
 * Starts a two-player match from the given page (the host) and returns the
 * guest's context. Used by tests that need a live board rather than the lobby.
 */
async function startTwoPlayerMatch(
  page: Page,
): Promise<{ pageB: Page; contextB: BrowserContext; matchId: string }> {
  const matchId = await enterTable(page, 'Ace');
  const browser = page.context().browser();
  if (!browser) throw new Error('no browser available for the second client');
  const contextB = await browser.newContext();
  const pageB = await contextB.newPage();
  await joinTable(pageB, 'Bit', matchId);

  await ready(page);
  await ready(pageB);
  const start = page.getByRole('button', { name: 'Start the match' });
  await expect(start).toBeEnabled({ timeout: 10_000 });
  await start.click();
  await expect(page.getByRole('group', { name: 'Match actions' })).toBeVisible({
    timeout: 15_000,
  });
  return { pageB, contextB, matchId };
}

/** Reads the authoritative snapshot the server published, via its HTTP view. */
async function serverSnapshot(matchId: string) {
  const res = await fetch(`${SERVER}/matches/${matchId}`);
  return (await res.json()) as {
    phase: string;
    tick: number;
    players: {
      playerId: string;
      name: string;
      money: number;
      ready: boolean;
      isHost: boolean;
      position: number;
    }[];
    spaces: { id: string; owned: boolean; owner: string }[];
    turn: { currentSeat: number; phase: string; round: number };
  };
}

/** The dice the client rendered, read back from its own view. */
async function rollEventFor(page: Page, tick: number) {
  return page.evaluate((t) => {
    const w = window as unknown as { __hjLastRoll?: { die1: number; die2: number } };
    void t;
    return w.__hjLastRoll ?? null;
  }, tick);
}

test.describe('game client', () => {
  test('creating a table lands in the lobby with members, invite and server status', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const matchId = await enterTable(page, 'Ace');

    expect(matchId).toMatch(/^m_/);
    await expect(page.getByText(/1 seated/)).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Members' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Invite' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Server' })).toBeVisible();
    await expect(page.getByText(new RegExp(`match=${matchId}`))).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ready', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Start the match' })).toBeDisabled();
    expect(errors).toEqual([]);
  });

  test('lobby exposes only server-legal controls', async ({ page }) => {
    await enterTable(page, 'Ace');

    // The board and its dock do not exist before the match starts.
    await expect(page.getByRole('group', { name: 'Match actions' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Roll/ })).toHaveCount(0);

    await ready(page);
    await expect(page.getByRole('button', { name: 'Not ready', exact: true })).toBeVisible();
    // One player is below the minimum, so Start stays unavailable.
    await expect(page.getByRole('button', { name: 'Start the match' })).toBeDisabled();
  });

  test('two real browser clients share a lobby and play the authoritative board loop', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);

    const matchId = await enterTable(page, 'Ace');
    const browser = page.context().browser();
    if (!browser) throw new Error('no browser available for the second client');
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    const errorsB: string[] = [];
    pageB.on('pageerror', (e: Error) => errorsB.push(String(e)));
    await joinTable(pageB, 'Bit', matchId);
    await expect(page.getByText(/2 seated/)).toBeVisible();

    // --- lobby: identity and rules are live between members ----------------
    await page.getByRole('tab', { name: 'You' }).click();
    await page.getByLabel('Display name', { exact: true }).fill('Ace II');
    await page.getByRole('button', { name: 'crown mark' }).click();
    await page.getByRole('button', { name: 'Save seat' }).click();
    await expect(pageB.getByText('Ace II')).toBeVisible({ timeout: 10_000 });

    // Host changes the rules: the guest sees them and every ready clears.
    await page.getByRole('tab', { name: 'Rules' }).click();
    await page.getByText('Edit the rules').click();
    await page.getByLabel('Starting chips').selectOption('2000');
    await page.getByRole('button', { name: 'Apply rules' }).click();
    await pageB.getByRole('tab', { name: 'Rules' }).click();
    await expect(pageB.getByText('2,000')).toBeVisible({ timeout: 10_000 });

    await ready(page);
    await ready(pageB);
    const start = page.getByRole('button', { name: 'Start the match' });
    await expect(start).toBeEnabled({ timeout: 10_000 });
    await start.click();

    const dockA = page.getByRole('group', { name: 'Match actions' });
    const dockB = pageB.getByRole('group', { name: 'Match actions' });
    await expect(dockA).toBeVisible({ timeout: 15_000 });
    await expect(dockB).toBeVisible({ timeout: 15_000 });

    await expect
      .poll(async () => (await serverSnapshot(matchId)).phase, { timeout: 15_000 })
      .toBe('playing');
    const playing = await serverSnapshot(matchId);
    expect(playing.turn.currentSeat).toBe(0);
    // The host rules change was not cosmetic: the started match uses it.
    expect(playing.players.every((p) => p.money === 2000)).toBe(true);

    await expect(page.getByRole('button', { name: /^Roll/ })).toBeEnabled({ timeout: 10_000 });
    await expect(pageB.getByRole('button', { name: /^Roll/ })).toBeDisabled();

    const actor = playing.turn.currentSeat === 0 ? page : pageB;
    await actor.getByRole('button', { name: /^Roll/ }).click();

    await expect
      .poll(async () => (await serverSnapshot(matchId)).tick, { timeout: 15_000 })
      .toBeGreaterThan(playing.tick);
    const afterRoll = await serverSnapshot(matchId);
    expect(afterRoll.players.some((p) => p.position > 0)).toBe(true);

    const lastRoll = actor.getByTestId('last-roll');
    await expect(lastRoll).toBeVisible({ timeout: 5_000 });
    const shown = (await lastRoll.textContent()) ?? '';
    const total = Number(shown.split('=').pop()?.trim());
    expect(total).toBeGreaterThanOrEqual(2);
    expect(total).toBeLessThanOrEqual(12);
    const rollEvent = await rollEventFor(actor, afterRoll.tick);
    if (rollEvent) {
      expect(rollEvent.die1 + rollEvent.die2).toBe(total);
    }

    await expect
      .poll(async () => (await serverSnapshot(matchId)).tick, { timeout: 10_000 })
      .toBe(afterRoll.tick);
    expect(errorsB).toEqual([]);

    if (testInfo.project.name === 'chromium-mobile') {
      const statusStrip = actor.getByLabel('Match status');
      await expect(statusStrip).toBeVisible();
      await expect(statusStrip).toContainText('Chips');
      await expect(statusStrip).toContainText('Turn');
    }

    await contextB.close();
  });

  test('mobile lobby stays reachable without horizontal overflow', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium-mobile', 'mobile-only');
    await enterTable(page, 'Ace');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(2);
    await expect(page.getByRole('button', { name: 'Ready', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Server' })).toBeVisible();
  });
});

test.describe('release traceability', () => {
  test('the client states the release the repository is on', async ({ page }) => {
    await enterTable(page, 'Ace');
    await expect(
      page.getByRole('banner').getByText(new RegExp(`v${RELEASE_VERSION.replace(/[.$]/g, '$&')}`)),
    ).toBeVisible();
  });

  test('the server identifies its own build', async ({ page }) => {
    const res = await page.request.get(`${SERVER}/version`);
    expect(res.ok()).toBe(true);
    const body = (await res.json()) as { version: string; commit: string };
    expect(body.version).toBe(RELEASE_VERSION);
    expect(body.commit).not.toBe('unknown');
    expect(body.commit).not.toBe('');
  });
});

test.describe('game accessibility', () => {
  test('a live board has no serious axe violations and exposes its state in text', async ({
    page,
  }) => {
    const AxeBuilder = (await import('@axe-core/playwright')).default;
    const { contextB } = await startTwoPlayerMatch(page);

    await expect(page.locator('canvas')).toHaveAttribute('aria-hidden', 'true');
    const board = page.getByLabel('Board state');
    await expect(board).toBeAttached();
    await expect(board).toContainText('In play');
    await expect(board.getByRole('heading', { name: 'Players' })).toBeAttached();
    await expect(board.getByRole('table')).toHaveCount(2);

    // The live region must exist before it has anything to say.
    const live = page.locator('[role="status"][aria-live="polite"]');
    await expect(live).toHaveCount(1);

    // Focus is handed to the board on arrival, not dropped on <body>.
    await expect(page.getByLabel('Match board and actions')).toBeFocused();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const serious = results.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    const summary = serious
      .map((v) => `${v.id}(${v.impact}): ${v.nodes.length} — ${v.nodes[0]?.target.join(' ')}`)
      .join('\n');
    expect(serious, summary).toEqual([]);

    await contextB.close();
  });

  test('dock controls meet the touch target minimum', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium-mobile', 'mobile-only');
    const { contextB } = await startTwoPlayerMatch(page);
    const buttons = page.getByRole('group', { name: 'Match actions' }).getByRole('button');
    const count = await buttons.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const box = await buttons.nth(i).boundingBox();
      // 44px is the comfortable target; 24px is the WCAG 2.2 AA minimum.
      expect(box?.height ?? 0, `button ${i} height`).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0, `button ${i} width`).toBeGreaterThanOrEqual(44);
    }
    await contextB.close();
  });
});
