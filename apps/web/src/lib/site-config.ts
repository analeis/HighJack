/**
 * Deployment-specific values inlined by Astro at build time.
 *
 * Astro exposes only `PUBLIC_`-prefixed variables to the browser bundle, and
 * freezes them into the output: changing one requires a rebuild, never a
 * dashboard edit.
 */

/**
 * Public origin of the deployed game client, or null when this build has
 * none. Trailing slashes are stripped so links concatenate predictably.
 */
export const GAME_URL: string | null =
  (import.meta.env.PUBLIC_GAME_URL ?? '').trim().replace(/\/+$/, '') || null;
