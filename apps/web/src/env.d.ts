/// <reference types="astro/client" />

interface ImportMetaEnv {
  /**
   * Public origin of the deployed game client, inlined by Astro at build time.
   *
   * Unset in a build that has no game deployment: the website must then show
   * honest local instructions rather than a link that leads nowhere.
   */
  readonly PUBLIC_GAME_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
