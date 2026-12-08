/**
 * The release record, newest first.
 *
 * Kept as data rather than inside the page: the changelog is also a source for
 * the current-release marker and for anything else that needs the version
 * history, and a 900-line array in a template file is not that.
 */
export interface ReleaseHighlight {
  label: string;
  tone: 'baize' | 'brass' | 'neutral';
  items: string[];
}

export interface Release {
  version: string;
  date: string;
  title: string;
  status: 'released' | 'in-development';
  highlights: ReleaseHighlight[];
}

export const RELEASES: Release[] = [
  {
    version: '0.3.1',
    date: '2026-12-08',
    title: 'One table, from the first click',
    status: 'released',
    highlights: [
      {
        label: 'The table',
        tone: 'brass',
        items: [
          'The create/join card and the lobby are now one modal that morphs in place: server rail on one side, tabs for members, rules and your seat on the other',
          'Rules can be chosen before the table exists and changed by the host inside the lobby; a rules change clears every ready',
          'Every member can set their own name, mark and color, and the chip updates for everyone',
          'Invite link and match id sit in the rail, next to live server status',
        ],
      },
      {
        label: 'Home',
        tone: 'baize',
        items: [
          'The hero headline is composed as three deliberate lines',
          'The primary action goes straight to the game client',
        ],
      },
      {
        label: 'Correctness',
        tone: 'neutral',
        items: [
          'The replay verifier reconstructs identity and rules changes from the durable log',
          'The legality guarantee now probes both new lobby actions',
          'Logo gradient ids are unique per instance, and the changelog data moved out of the page file',
          'Browser verification now proves the configured /game launch reaches the real lobby',
        ],
      },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-08',
    title: 'A sleeker table',
    status: 'released',
    highlights: [
      {
        label: 'Design system',
        tone: 'brass',
        items: [
          'A new material palette: warm ink and paper, one brass accent, oxblood for risk and baize for the table',
          'Fraunces for display, Instrument Sans for the interface, IBM Plex Mono for money and machine text',
          'Sharper corners, quieter shadows, and status as a dot and a word instead of a pill on everything',
        ],
      },
      {
        label: 'Website',
        tone: 'baize',
        items: [
          'Every page rebuilt on the new system, with the game itself as the primary action',
          'An interactive board preview on the home page, and a designed 404',
          'The changelog moved to a timeline, and the feature catalog is grouped by real status',
        ],
      },
      {
        label: 'The table',
        tone: 'neutral',
        items: [
          'The lobby now replaces the board until the host starts: members, invite link, personal mark and colour, and the house rules on one screen',
          'The host can change the rules in the lobby; every ready clears so nobody consents to rules they did not see',
          'Rules can also be chosen before the table is created',
          'The board renderer was rebuilt: a baize table, property bands, owner pins, a centre readout and ceramic tokens',
        ],
      },
      {
        label: 'Diagnostics',
        tone: 'brass',
        items: [
          'A private /_diag/ console embedded in the Go server, behind HTTP Basic auth',
          'Overview, live matches and logs, with a bounded in-memory log window and a live tail',
        ],
      },
    ],
  },
  {
    version: '0.2.27',
    date: '2026-12-08',
    title: 'The game goes live',
    status: 'released',
    highlights: [
      {
        label: 'Deployed, not just built',
        tone: 'brass',
        items: [
          'The website and the game client are published as separate static sites on Cloudflare Pages',
          'The authoritative Go server runs on Render as a single instance, with match data in SQLite on the instance filesystem',
          'Deploys are started from GitHub Actions, so a release tag deploys the exact commit that was certified',
        ],
      },
    ],
  },
  {
    version: '0.2.26',
    date: '2026-12-01',
    title: 'Simpler match storage',
    status: 'released',
    highlights: [
      {
        label: 'One file for match data',
        tone: 'brass',
        items: [
          'HighJack can save match data to a local SQLite file without a separate database service',
          'Saved matches that were still open when the server stopped are marked interrupted when it restarts',
        ],
      },
    ],
  },
  {
    version: '0.2.25',
    date: '2026-11-22',
    title: 'A guard that resolves, and a settled topology',
    status: 'released',
    highlights: [
      {
        label: 'The format guard was still bypassable',
        tone: 'brass',
        items: [
          'It checked the name “format:check”, but that is just a label. Redefining the label to the writing formatter kept the guard green while files were silently rewritten — the same soundness hole it was meant to close',
          'It now resolves the alias to the actual script and checks that, so redefining it to a writing formatter fails repository sanity. Proven by making that change and watching the guard catch it',
        ],
      },
      {
        label: 'One backend instance, by decision',
        tone: 'baize',
        items: [
          'The deployment topology is settled: exactly one backend instance per deployment, never two against one database. The boot-time interrupted-sweep is the correct restart policy for that topology, so the multi-instance risk is accepted rather than fixed',
          'SQLite was reconsidered for a single-instance world and deferred to its own dedicated release — the switch is release-grade and needs a full database-gate certification',
        ],
      },
    ],
  },
  {
    version: '0.2.24',
    date: '2026-11-21',
    title: 'Gates that check what they claim',
    status: 'released',
    highlights: [
      {
        label: 'The format gate now really checks',
        tone: 'brass',
        items: [
          'It ran the writing formatter, so an unformatted file was silently fixed and the build still passed — despite the step being named “Format check”. Worse, certification captures the tree before gates run, so that gate could produce a report naming a tree it had then changed',
          'It now runs the check-only form, which fails on a file that needs formatting and never writes. Proven by planting an unformatted file: the gate failed and left it untouched',
        ],
      },
      {
        label: 'Every workspace suite is certified',
        tone: 'baize',
        items: [
          'The TypeScript test gate listed three workspaces, omitting the website. Root test runs covered it; certification and CI did not. The website is now included, with a first unit test for its status labels and system catalog',
          'Repository sanity now holds both properties mechanically: the format gate must be check-only, and every workspace with a test script must appear in the TypeScript test gate. Both were proven to fail on the old definitions',
        ],
      },
    ],
  },
  {
    version: '0.2.23',
    date: '2026-11-21',
    title: 'The stricter check is now a gate',
    status: 'released',
    highlights: [
      {
        label: 'Staticcheck, enforced',
        tone: 'brass',
        items: [
          'The static analysis that found dead code in v0.2.20 is now a release gate. It catches the unused helpers, ineffectual assignments and shadowed arguments that go vet does not',
          'It runs with a pinned version through the same native go-run-at-version pattern the vulnerability scan uses, so CI needs no new tool install',
          'The gate was proven to fail: reintroducing an unused function made it report the dead code and stop the build. The one deliberate finding — a typed-nil precondition in a test — carries a documented exemption',
        ],
      },
      {
        label: 'Certification',
        tone: 'baize',
        items: [
          'Certification now runs 19 gates. The gate definitions, CI invocation and documentation were updated together, and the repository sanity check confirms CI still enforces every gate',
        ],
      },
    ],
  },
  {
    version: '0.2.22',
    date: '2026-11-21',
    title: 'Honest dependency placement',
    status: 'released',
    highlights: [
      {
        label: 'Workspace hygiene',
        tone: 'brass',
        items: [
          'The game client listed Tailwind and its Vite plugin as runtime dependencies, though only the build config imports them. They are dev dependencies now, matching the website',
          'The README said Bun ≥ 1.3, but the toolchain requires ≥ 1.4.4 — the typecheck gate uses a command that does not exist in 1.3. A new developer following the README could hit a broken toolchain on day one',
          'The lockfile metadata was refreshed to the current release, and a frozen install still resolves cleanly',
        ],
      },
      {
        label: 'What did not change',
        tone: 'baize',
        items: [
          'The workspace layout was audited in depth and found already native and correct: the filter expressions, the workspace protocol, the single lockfile, and the deliberately separate build scripts and gates all stay as they are',
        ],
      },
    ],
  },
  {
    version: '0.2.21',
    date: '2026-11-21',
    title: 'A test that finally runs',
    status: 'released',
    highlights: [
      {
        label: 'ENG-5 is actually tested now',
        tone: 'brass',
        items: [
          'The regression test for tying wealth by lowest seat had skipped since the day it was written. It discarded the state after a player rejoined, so the seat/slice divergence it was meant to build never existed',
          'The joined state is now kept and the divergence is asserted directly. The test fails if the engine scans players in slice order instead of seat order — verified by temporarily breaking the tie-break and watching it catch the wrong winner',
          'Three more defensive skips became hard failures, so a precondition that stops holding fails the suite instead of quietly dropping the assertions',
        ],
      },
      {
        label: 'Scope',
        tone: 'baize',
        items: [
          'One engine test family, standard library only. No production code, dependency, gate or CI change',
        ],
      },
    ],
  },
  {
    version: '0.2.20',
    date: '2026-11-21',
    title: 'Clean under a stricter light',
    status: 'released',
    highlights: [
      {
        label: 'Dead code, removed',
        tone: 'brass',
        items: [
          'Running staticcheck and golangci-lint over the server found dead code left behind by earlier refactors: an unused board helper, an unused test helper, and a cluster of unused client-test helpers and buffering field',
          'A stray nineteen-line comment describing the commit-reconciliation logic had been left in the rate-limiter file when that code moved. It is now with the function it documents, where it belongs',
          'An ignored context parameter was removed. Its function deliberately builds a fresh timeout because the caller’s context may have expired during the failed commit — that reason is now written down next to it',
        ],
      },
      {
        label: 'What the tools did and did not say',
        tone: 'baize',
        items: [
          'govulncheck found no vulnerabilities, and the go vet gate was already clean. The stricter tools cut staticcheck findings from nine to one and golangci-lint from sixteen to seven',
          'The remaining findings were inspected and left alone: a typed-nil comparison that is the deliberate point of a regression test, and style-only suggestions. Neither tool is a release gate; the change adds no gate or CI step',
        ],
      },
    ],
  },
  {
    version: '0.2.19',
    date: '2026-11-21',
    title: 'No silent skips',
    status: 'released',
    highlights: [
      {
        label: 'The delivery tests always run',
        tone: 'brass',
        items: [
          'Two multiplayer tests could skip when a dice-driven scenario did not arise, silently dropping the assertions that a purchase or a retried action reaches the other client exactly once. A green suite said nothing about those paths',
          'The purchase test now uses a board of affordable properties, which forces a buy decision on the opening roll. The duplicate-sequence test starts from a state where a roll is always legal. No random walk and no control over the match seed',
          'The remaining defensive skips became hard failures: if a precondition stops holding, the test fails instead of quietly skipping its assertions',
        ],
      },
      {
        label: 'Scope',
        tone: 'baize',
        items: [
          'One test file, standard library only. No production code, dependency, gate or CI change. Five consecutive race-detector runs stay green',
        ],
      },
    ],
  },
  {
    version: '0.2.18',
    date: '2026-11-21',
    title: 'The replay verifier',
    status: 'released',
    highlights: [
      {
        label: 'The retained data now has a consumer',
        tone: 'brass',
        items: [
          'The engine has long kept the information a replay would need: a seed-derived match seed, seed-derived player ids, and event payloads that carry the seed. Nothing read it back. A verifier now does',
          'It reconstructs the action sequence from the durable event rows, re-executes from genesis with the stored root seed, and requires byte-identical event payloads and final state',
          'A tampered event is rejected, so the check cannot pass vacuously. The seed and id-derivation guarantees that justified retaining the data are exercised directly by the reconstruction',
        ],
      },
      {
        label: 'Scope',
        tone: 'baize',
        items: [
          'One test file, standard library only. No production code, dependency, gate or CI change. The real PostgreSQL log stays covered by its own gated suite',
        ],
      },
    ],
  },
  {
    version: '0.2.17',
    date: '2026-11-20',
    title: 'Fuzzing the rules',
    status: 'released',
    highlights: [
      {
        label: 'The guarantees with no test',
        tone: 'brass',
        items: [
          'Four engine guarantees were documented but untested: exactly one tick per accepted action, no event from an action that changes nothing, exactly two dice draws in fixed order, and a clone that never aliases the original',
          'Go’s built-in fuzzer now drives seeded action sequences and checks those properties after every transition. It uses only the standard library, so no dependency, gate or CI definition changed',
          'A short fuzzing session covered well over a hundred thousand executions without a finding. The durable corpus lives in the test file, so any future failure reproduces from a single seed',
        ],
      },
      {
        label: 'Also',
        tone: 'baize',
        items: [
          'Removed a dead helper closure from the board determinism test; the live per-action variant was the one actually running',
          'The test roadmap now says which tiers exist rather than presenting all four as future work',
        ],
      },
    ],
  },
  {
    version: '0.2.16',
    date: '2026-11-20',
    title: 'A net under the interface',
    status: 'released',
    highlights: [
      {
        label: 'The game UI is tested now',
        tone: 'brass',
        items: [
          'The player-facing surface has unit tests for the first time. They cover the action dock’s one-primary-at-a-time hierarchy, the side panel headings, the header’s release and match line, the lobby’s pinned labels, the status banner and the live region',
          'The screen-reader board has its own tests, so the engine words that used to leak into it are now held out by a gate rather than by a promise',
          'The label module is tested directly: every connection state, player state and end reason must read as plain English, including an unknown value arriving from a newer server',
          'Component tests opt into jsdom per file; the store and network tests keep the faster node environment. No gate definition changed',
          'The browser harness ports can now be moved with environment variables, so a local run no longer collides with another project holding port 8080',
        ],
      },
      {
        label: 'Why this matters',
        tone: 'baize',
        items: [
          'The last two releases changed every visible surface, but the only net over those changes was the browser suite. The audit found thirteen game UI modules with no unit tests. That gap is closed for the player-facing ones',
        ],
      },
    ],
  },
  {
    version: '0.2.15',
    date: '2026-11-17',
    title: 'The board catches up',
    status: 'released',
    highlights: [
      {
        label: 'The redesign, finished',
        tone: 'brass',
        items: [
          'The canvas board now uses the shipped palette. Its colours are still literals, because PixiJS cannot read CSS variables, but a repository check holds that mirror to the token file so the board cannot drift again',
          'The logo, both favicons and the browser theme colour use the new palette too. No surface is left rendering in the retired greens and golds',
          'Five links had a hover colour that did not exist as a token, so nothing happened on hover. They now brighten to ivory. The side panel has its headings back, the turn steps are a list again, and the mobile navigation marks the current page the same way the desktop one does',
        ],
      },
      {
        label: 'Words, not wire values',
        tone: 'baize',
        items: [
          'Connection state, player state and the reason a match ended read as plain English everywhere — including the screen-reader board and the live region. The engine values stay underneath the interface',
        ],
      },
      {
        label: 'Documentation that earns its place',
        tone: 'baize',
        items: [
          'A check now holds every current document’s status line to the release version. The stale ones said v0.2.7 and v0.2.0 long after those releases shipped',
          'Duplicated and dangling documentation was trimmed, the architecture and design docs now describe the game that exists, and the four dependency ranges that disagreed across workspaces were aligned',
        ],
      },
    ],
  },
  {
    version: '0.2.14',
    date: '2026-11-17',
    title: 'A quieter, more considered interface',
    status: 'released',
    highlights: [
      {
        label: 'The site',
        tone: 'brass',
        items: [
          'A new palette: near-neutral surfaces, warm ivory text and a single gold accent. Green is no longer applied everywhere; it is reserved for the board itself',
          'Headings are lighter and tighter, section labels are normal-case (a few small mono eyebrows remain as accents), and the blurred colour blobs and card-on-card layout are gone. Sections are separated by space and a thin rule',
          'The hero leads with the game you can play and a quiet board motif. A band of four facts replaces a paragraph of claims, and the navigation is four destinations plus a source link',
        ],
      },
      {
        label: 'The game screen',
        tone: 'baize',
        items: [
          'One clear primary action at a time: the move that advances the game is filled gold, supporting actions are outlined, and the lobby and dock share the same hierarchy',
          'The interface speaks the language of players. Engine states became Playing, Out and Away, ticks are gone, and section labels read as plain sentences',
          'The connection state is a small dot and a word in the top bar, and the frame counter is shown only in development builds',
        ],
      },
      {
        label: 'Tooling',
        tone: 'baize',
        items: [
          'CI floats its toolchains: the newest stable Go, the newest active Node LTS, and the latest Bun. Pinned patches had twice drifted into failures that looked like code problems',
          'The workspace scripts are simpler: one filter drives the tests and the builds, a single check command runs every static gate, and the setup notes map out the script graph',
        ],
      },
    ],
  },
  {
    version: '0.2.13',
    date: '2026-11-17',
    title: 'Clearer words, current dependencies',
    status: 'released',
    highlights: [
      {
        label: 'The site says what exists',
        tone: 'brass',
        items: [
          'The homepage no longer opens with wagers, auctions and events that are not built. It now leads with the game you can play: dice, property, rent, tax and bankruptcy',
          'The three "bets" became three facts about how the game works. The game page dropped its tour of trade desks and chip physics, and the rules page no longer promises a rulebook "coming with v0.2"',
          'The about page keeps the story and drops the purple prose. Every system tagline now says what the system does, and its status badge says whether you can play it',
          'Inline links are underlined as well as coloured, so they do not depend on colour alone',
        ],
      },
      {
        label: 'The game screen reads plainly too',
        tone: 'baize',
        items: [
          'The lobby tells you what to do instead of describing the server. Button hints say what happens, with no parentheticals about systems that do not exist',
          'The dock uses consistent wording for readiness and match end, and labels its buttons with a colon instead of a dash',
        ],
      },
      {
        label: 'Dependencies and pipeline',
        tone: 'baize',
        items: [
          'Every dependency with a compatible update was bumped, across the root and all four workspaces, plus pgx, x/sync and x/text on the Go side',
          'Solid 2.0 was investigated and skipped. Both vite-plugin-solid and the Astro Solid integration still require 1.x, so upgrading the framework alone would break the build',
          'CI installs with a frozen lockfile again, so a tag resolves the same packages every time',
          'A stale lockfile briefly broke the Astro checker. A clean resolution fixed it, and the setup notes now say why',
        ],
      },
    ],
  },
  {
    version: '0.2.12',
    date: '2026-10-22',
    title: 'The document now describes the protocol, and the gate cannot hang',
    status: 'released',
    highlights: [
      {
        label: 'The protocol document caught up with the protocol',
        tone: 'brass',
        items: [
          'The protocol overview described the wire as it was four releases ago: it listed four server frames, omitted the four the server actually sends, and presented the per-event frame as current when the server stopped sending it long ago',
          'It is now correct, and a repository check holds it to the shared contract — so a frame cannot reach the wire without being documented, and cannot be documented without existing',
          'The legacy per-event frame is now labelled as the compatibility path it is, rather than as the current one',
        ],
      },
      {
        label: 'A table you left an hour ago is still there',
        tone: 'baize',
        items: [
          'The idle clock now starts when the last connected client leaves, rather than at their last move. It is more accurate — a table you left five minutes ago should not be reclaimed — and it removes a clock read from every single action',
          'The list of active players was allocated and sorted eight times per action, twice over for the same state, and two callers wanted only a count',
        ],
      },
      {
        label: 'The pipeline cannot hang, and says what it did',
        tone: 'baize',
        items: [
          'A gate that hung used to hang the certification, with no diagnosis. It is now killed, and the report names the gate and says what to do about it',
          'The report distinguishes a gate that could not run from one that never ran because an earlier gate failed, which are very different facts',
          'Nine unused exports and a component nothing used were removed, and the linter now covers the whole front end in the format GitHub renders best',
        ],
      },
    ],
  },
  {
    version: '0.2.11',
    date: '2026-10-21',
    title: 'Hygiene: the gate that could not run in CI',
    status: 'released',
    highlights: [
      {
        label: 'The release gate now runs everywhere it should',
        tone: 'brass',
        items: [
          'The previous release was certified locally and failed in CI, on the same commit, for the same check. CI pinned an older Bun than the typecheck gate needs, so the check it ran did not exist there',
          'The requirement is now stated once, as a minimum version, and the repository refuses a build that pins anything below it. Re-pinning the old version, lowering the requirement, or adding the old version pin back each fail the check',
          'CI installs the newest Bun rather than a fixed one, so a regression in the newest release surfaces immediately instead of at the next version bump',
        ],
      },
      {
        label: 'The commands do what they say',
        tone: 'baize',
        items: [
          'The root test command ran a shell loop into three directories by hand. It now uses the workspace filter, so a new workspace is picked up without editing anything',
          'The local test command was weaker than the release check it was meant to preview — no race detector, and a cached result could look like a pass. It is now the same',
          'Type checking has one command for all three checkers, and the format command has a check-only twin',
          'The website had a test command that ran nothing, and collecting the browser tests as if they were unit tests made a failure that had nothing to do with the code',
        ],
      },
      {
        label: 'Dependencies and infrastructure',
        tone: 'baize',
        items: [
          'Two version pins were removed as no-ops: the constraints that made them necessary no longer exist. The security floor they provided is now held by the dependency audit, which is one mechanism rather than two',
          'The pin that keeps the two browser-testing packages on one core version is kept, as a range so it still floats',
          'The database moved to PostgreSQL 18 and the image to a current Alpine, and the backend now sets up its own Go toolchain in the browser job instead of relying on the runner image',
          'An unreferenced script was removed, and five design documents that still said "v0.1.0 Foundation" were corrected',
        ],
      },
    ],
  },
  {
    version: '0.2.10',
    date: '2026-10-21',
    title: 'A leaner toolchain, and a website that is actually linted',
    status: 'released',
    highlights: [
      {
        label: 'Four tools became two, and one of them is Bun',
        tone: 'brass',
        items: [
          "Type checking now runs through Bun's own checker. It reads the same tsconfig, reports the same errors, needs no TypeScript package at all, and is about eighteen times faster",
          'The reference typechecker runs alongside it, and both must be clean. That is stronger than either alone: a mistake in one is caught by the other',
          'ESLint and Prettier are gone, replaced by oxlint and oxfmt — seventy-odd packages down to seven, and neither of them needs a TypeScript API',
          'The formatter configuration was migrated from the old Prettier config, so the reformat touched two files rather than the whole repository',
        ],
      },
      {
        label: 'The website is linted for the first time',
        tone: 'baize',
        items: [
          'Every Astro file was silently skipped by the old linter — it reported them as having "no matching configuration". The whole site, changelog and game page included, was formatted but never checked',
          'The new linter reads Astro frontmatter and understands the template, so an import used only in a template is not mistaken for an unused one',
        ],
      },
      {
        label: 'And the code itself',
        tone: 'baize',
        items: [
          'The retained event history no longer allocates on every action. Copying the window into a fresh slice cost about eleven kilobytes per action; copying it down in place costs none. The trim is about fifteen times faster and the memory is gone',
          "The game client's nine hundred-line component file is now seven focused modules, and the match runtime's thousand-line file is now a runtime, a registry and a rate limiter",
          'The Solid ref idiom is the same everywhere, so the assignment is visible in the source instead of being implied by a compiler transform',
          "A dead wrapper that the tests covered while production never called it is gone, and the lobby's cross-origin check now matches the socket's",
        ],
      },
    ],
  },
  {
    version: '0.2.9',
    date: '2026-10-01',
    title: 'A seat that is forgotten, and a pipeline that says what is wrong',
    status: 'released',
    highlights: [
      {
        label: 'A seat is released when it should be',
        tone: 'brass',
        items: [
          'The reconnect token is now stored per match rather than under one global key, so joining a second table no longer throws away the first',
          'A seat is dropped when its match ends, when the player leaves, and when the server says the match or the token is gone. The "forget" function existed and was called from nowhere, so a token that never expires and is never revoked sat in local storage for the life of the browser, and a reload kept returning the player to a table they had already left',
          'At most eight seats are kept, because every one of them is a bearer credential',
        ],
      },
      {
        label: 'The pipeline names its own problems',
        tone: 'baize',
        items: [
          'The lint gate now says "the root dependencies are not installed" instead of failing deep inside a linter with a module-not-found error that points at the wrong thing',
          'The certification pipeline itself is now linted. It produces the evidence for every other claim in this project, and it was type-checked but never linted — adding the coverage found an unused import on its first run',
          'The repository job no longer installs five hundred packages to run two scripts that import nothing but the standard library',
        ],
      },
      {
        label: 'The smaller ones',
        tone: 'neutral',
        items: [
          'A migration added late with a number below one already applied is now refused rather than silently skipped. The old watermark could not tell "already run" from "will never run", and the second leaves the schema behind the code',
          'The configuration package has tests for the first time',
          'Two dead parameters and a dead block are gone',
        ],
      },
    ],
  },
  {
    version: '0.2.8',
    date: '2026-09-30',
    title: 'The protocol contract now matches the wire',
    status: 'released',
    highlights: [
      {
        label: 'Two contracts that had quietly disagreed',
        tone: 'brass',
        items: [
          'The shared protocol required a "seed" field on a game-start event that the server deliberately never sends. The seed determines every future roll, so publishing it would let any participant predict the rest of the match — and the validator that checked incoming events rejected every game-start the server actually sent',
          'The server sends the list of spaces that reverted to the bank when a player goes bankrupt, and the contract did not describe the field at all, so a client reading the contract could not know it existed',
          'The client now reverts exactly the spaces the event names, rather than inferring it from ownership',
        ],
      },
      {
        label: 'Parity is now checked at the field level',
        tone: 'baize',
        items: [
          'The existing parity tests compare the names the two sides use. A new suite compares the shape of every event as it appears on the wire against the contract, by encoding a fully populated sample of each with the production encoder — so anything the encoder removes, and anything that can be omitted, is accounted for by construction',
          'The contract carries a compile-time assertion that it does not require a seed. If that field is ever added back, the build fails on the line that caused it',
          'The shared fixture for a game-start event no longer claims a field the wire does not have',
        ],
      },
    ],
  },
  {
    version: '0.2.7',
    date: '2026-09-29',
    title: 'A build that can say what it is',
    status: 'released',
    highlights: [
      {
        label: 'One version, everywhere, checked',
        tone: 'brass',
        items: [
          "The release version now lives in one file, VERSION, and everything that states a version reads it: the workspace manifests, the game client's build, the server binary, and the release tag",
          'The server binary is built with its version and commit linked in, so /version reports what is actually running. It used to report "dev" and "unknown" for every build, because no build path in the repository ever passed it a version at all — the container image even accepted the metadata as build arguments that nothing ever supplied',
          'The game client states its release in the top bar on every screen, not only a wide one. The badge was a literal, and it was two releases stale',
          'The container image and the browser-test server are both built the way the release builds them, so what the tests exercise is what ships',
        ],
      },
      {
        label: 'The versions cannot drift apart again',
        tone: 'baize',
        items: [
          'A repository check fails if the manifests, the client, or the release version disagree. It is a check rather than a convention, so the disagreement cannot come back',
          'The README described the project as a foundation "not yet the full game", four releases and a playable board loop ago',
        ],
      },
    ],
  },
  {
    version: '0.2.6',
    date: '2026-09-28',
    title: 'The lobby can no longer be exhausted',
    status: 'released',
    highlights: [
      {
        label: 'Nobody can lock the lobby out',
        tone: 'brass',
        items: [
          'Idle matches are now reclaimed. A match with no connected client that has not changed for an hour is evicted every minute, so the registry shrinks instead of only growing',
          'A match with a connected client is never evicted, however long it sits. A slow game, a player thinking, and a lobby waiting for a second player are all left alone',
          'The lobby is rate-limited per client address: 60 requests a minute by default, shared by match creation and seat claims. The WebSocket transport already limited actions; the HTTP surface did not, and it is the only one that creates durable state without a credential',
          'Both bounds were added together, because either alone was insufficient. The bound alone meant a script could fill the registry and keep it full forever; the sweep alone would have left it unbounded in principle',
        ],
      },
      {
        label: 'The documentation now says what the code does',
        tone: 'baize',
        items: [
          'The backend notes claimed the registry was "bounded and swept". It was bounded, and never swept. They also claimed the match lock being held across a database commit was fixed in v0.2.2. It was not, and it is still not — it is correct for a single instance, bounded at five seconds, and fixing it properly needs a design change rather than a patch',
          'The configuration package had no tests at all. It is the one place where a typo in an environment variable turns into a server that behaves differently from the one the operator intended',
        ],
      },
    ],
  },
  {
    version: '0.2.5',
    date: '2026-09-27',
    title: 'Correctness: a split transition, an honest refusal, and a flaky gate',
    status: 'released',
    highlights: [
      {
        label: 'A client is no longer handed half a transition',
        tone: 'brass',
        items: [
          "The retained event window is now trimmed on tick boundaries on every path, not only on the join path. Counting events cut a transition in half, because one transition emits several events that share a tick and the tick is the transition's identity on the wire",
          'A client resuming just below the oldest retained tick was served the tail of a split transition — a purchase without its payment, or a turn advance without the roll that caused it',
          'The defect was intermittent, because it depended on where the cut happened to land. It is now reproduced deterministically across pinned seeds, and the trim itself is tested directly',
        ],
      },
      {
        label: 'Refusals report what they are',
        tone: 'baize',
        items: [
          'A full match registry now answers 503 rather than 500. It is a capacity condition, not a server fault, and an operator reading the logs was being told the process was broken when it was working correctly and declining more work',
          'A custom board sent in a chunked request is now applied. The body was only read when the request declared a length, so every streaming client silently got the default board while the response reported success',
        ],
      },
      {
        label: 'The certification gate stopped failing at random',
        tone: 'baize',
        items: [
          'Two tests failed for reasons that had nothing to do with what they checked, and both were dependent on random values',
          'One asserted that a roll is never offered again, which is false when the dice are a double — a double grants an extra roll, and a double happens on one roll in six',
          'The other replaced the first character of a random hash with a fixed character, which is not a mutation at all when the hash already began with it — about one hash in sixteen',
          'Together these made roughly one certification run in five fail spuriously. A gate that fails at random is a gate whose green result means less than it appears to',
        ],
      },
    ],
  },
  {
    version: '0.2.4',
    date: '2026-09-26',
    title: 'Accessibility, and a CI pipeline that stopped lying',
    status: 'released',
    highlights: [
      {
        label: 'The board can be played without seeing it',
        tone: 'brass',
        items: [
          "The board is now described in words: phase, round, whose turn it is, the dice, every player's chips, position and state, and every space with its price, rent and owner — as real headings and tables, so a screen reader can navigate to the part it wants",
          'The canvas is hidden from assistive technology instead of announcing "HighJack board rendered from authoritative match state", which described the drawing method and nothing about the game',
          "Turn is marked by a ring on the active token, and ownership by the owner's initial on the space. Both were colour and animation only",
          'Under "reduce motion" the board now still shows whose turn it is. The turn indicator had been a pulse, and the animation code was disabled entirely for those users, so the game became unplayable rather than calmer',
        ],
      },
      {
        label: 'Reachable and announced',
        tone: 'baize',
        items: [
          'Turn, dice, readiness and connection changes are announced through a live region that is mounted once and never removed. The previous ones were mounted together with the message, which is why they announced nothing',
          'Focus moves to the board when a match starts, instead of being dropped on the document when the lobby unmounted',
          'Action buttons meet a 44px touch target, and the dock is a labelled group rather than a navigation landmark full of buttons',
        ],
      },
      {
        label: 'The pipeline now has to agree with itself',
        tone: 'baize',
        items: [
          'Backend CI runs the Go toolchain directly. Gating `go vet` and the race detector through a JavaScript runner meant the Go build depended on a runtime it never installed',
          'A repository check fails if any gate defined in the pipeline is not enforced by CI. That drift is not hypothetical: a `-run` filter once made a green step skip the tests it was named after',
          'Accessibility is now scanned on a live board on the real game origin, not only on a static lobby page',
        ],
      },
    ],
  },
  {
    version: '0.2.3',
    date: '2026-09-26',
    title: 'Client correctness and a playable experience',
    status: 'released',
    highlights: [
      {
        label: 'The client no longer decides the rules',
        tone: 'brass',
        items: [
          "The engine now computes which actions a player may take and sends it with every snapshot and every transition, so the interface renders the server's answer instead of re-deriving affordability, turn ownership and start eligibility",
          'A redundant ready toggle is refused rather than accepted as a silent no-op that still advanced the tick and still cost a write',
          'Decline stays available when a property is unaffordable. Gating it on affordability made a legal action unreachable and could strand a turn with every control dead',
          'The ready control is a real toggle, so a player who inherits the host role can withdraw',
        ],
      },
      {
        label: 'Playable',
        tone: 'baize',
        items: [
          'A dropped connection no longer wedges the table: the pending action is released, the buttons recover, and a click while offline says so instead of vanishing',
          'Players can join an existing table by match id, and a reload rejoins the same table instead of orphaning it',
          'A phone player can finally see their chips, whose turn it is, the round and their holdings. The information panel was hidden on small screens',
        ],
      },
      {
        label: 'Correct merge, real verification',
        tone: 'baize',
        items: [
          'An older snapshot can no longer rewind a newer view, and a re-delivered transition is applied once instead of charging rent twice',
          'The two-client browser test is now two real browser clients driving the real interface, replacing a raw WebSocket that never rendered a dock',
          'The browser harness never reuses an existing game server or preview. A leftover server from an earlier build was answering /health while running entirely different rules, which is how a broken release was certified twice',
        ],
      },
    ],
  },
  {
    version: '0.2.2',
    date: '2026-09-26',
    title: 'Multiplayer integrity and durability',
    status: 'released',
    highlights: [
      {
        label: 'Seats and authorization',
        tone: 'brass',
        items: [
          'Claiming a seat is refused on the socket. It previously minted a player with no reconnect token that could never be bound or removed, while consuming a seat — repeating it filled the match permanently',
          'A seat claim is now a real transition: state, events, snapshot and the player row commit in one transaction, and it is published to the table immediately',
          'A seat claim that cannot be committed consumes nothing, so an interrupted request no longer leaves a seat nothing can release',
        ],
      },
      {
        label: 'Delivery and recovery',
        tone: 'baize',
        items: [
          'A transition is delivered as one batched frame, so two transitions can no longer interleave on a single connection and leave a peer with the wrong turn and the wrong ownership',
          'A new connection receives nothing until its snapshot has been written, so it can never apply a transition the snapshot does not contain',
          'A commit that reports an error is reconciled against the stored state instead of being rolled back in memory. The old behaviour left memory a tick behind, and every later action then failed on a duplicate key, bricking the match',
          'Migrations are applied at boot and readiness checks the schema, so a server can no longer report itself ready against a database it cannot write to',
          'The server keeps idle connections alive, which it advertised but never did: an idle lobby or a long think used to be disconnected after 90 seconds',
        ],
      },
      {
        label: 'Hardening',
        tone: 'baize',
        items: [
          'Live matches and rate-limiter keys are both bounded and swept, closing an unauthenticated path to unbounded memory',
          'Outside development, an unconfigured origin allow-list now refuses browser origins instead of accepting any',
          'The match seed is no longer broadcast to clients; it stays in the durable event payload for replay',
          'Reconnect tokens are compared in constant time',
        ],
      },
    ],
  },
  {
    version: '0.2.1',
    date: '2026-09-26',
    title: 'Stabilization — evidence and engine correctness',
    status: 'released',
    highlights: [
      {
        label: 'Certification integrity',
        tone: 'brass',
        items: [
          'The certification report now identifies the tested tree, not just the last commit, and refuses to certify a dirty tree',
          'A skipped mandatory gate fails certification; optional gates are recorded as skipped, never as passed',
          'Dependency audit, Go vulnerability scan and the race detector are now certification gates, not CI-only steps',
          'CI invokes the same shared gate list instead of restating the commands, and the database gate no longer filters out the tests it exists to run',
        ],
      },
      {
        label: 'Verification coverage',
        tone: 'baize',
        items: [
          'First tests for the match runtime: authorization, sequence idempotency, broadcast delivery, retention and rate limiting',
          'The multiplayer integration test now genuinely drives two WebSocket clients through one match, as its header always claimed',
          'Protocol parity tests assert the TypeScript and Go vocabularies are the same set, in both directions',
          'Server frame fixtures are compared against bytes the real handler writes, not against a map built inside the test',
        ],
      },
      {
        label: 'Correctness fixes',
        tone: 'baize',
        items: [
          'Leaving a match now returns your properties to the bank, as bankruptcy already did — previously they stayed owned by an eliminated player, unpurchasable and rent-free',
          'A retried action is answered without re-publishing its events, so a lost acknowledgement can no longer charge rent twice on every player',
          'The start bonus and doubles streak are bounded, closing an integer overflow that could drive a balance negative',
          'Ties in wealth victories are broken by seat as documented, and validation errors are reported in a deterministic order',
          'A failed join no longer leaves an unusable seat behind, and a corrupt snapshot is rejected instead of panicking mid-match',
        ],
      },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-09-26',
    title: 'First table — the board loop',
    status: 'released',
    highlights: [
      {
        label: 'Playable board loop',
        tone: 'brass',
        items: [
          'A 24-space board as validated, canonical, hashed configuration data rather than hardcoded geometry',
          'Two-dice rolls, clockwise movement, start bonuses, and landing on owned property, tax or neutral space',
          'Buy or decline a property, pay rent to the owner, pay tax to the bank',
          'Doubles grant an extra roll up to a streak cap; the turn then passes',
          'No debt: a missed mandatory payment is an atomic bankruptcy, holdings return to the bank, and the turn moves on',
          'Victory by last player standing, target wealth, or a round limit',
        ],
      },
      {
        label: 'Server & client',
        tone: 'baize',
        items: [
          'Authoritative Go engine: pure, deterministic, and free of clock, I/O and randomness',
          'Private multiplayer matches over a versioned wire protocol with reconnect tokens stored only as hashes',
          'SolidJS client over a GPU-rendered PixiJS board that renders server state and computes no dice, rent or ownership itself',
        ],
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-08-26',
    title: 'Foundation',
    status: 'in-development',
    highlights: [
      {
        label: 'Architecture',
        tone: 'brass',
        items: [
          'Bun monorepo: website (apps/web), game-client shell (apps/game), protocol and UI packages',
          'Go 1.26 modular-monolith backend with health/readiness/version surface and graceful shutdown',
          'Deterministic game-engine boundary: phases, players, actions, events, seeded RNG',
          'Shared client/server protocol with cross-language fixture tests (TypeScript ↔ Go)',
        ],
      },
      {
        label: 'Website & design',
        tone: 'baize',
        items: [
          'Full product site with responsive layouts and accessibility baseline',
          'Design system: felt-and-gold token set plus shared Solid primitives',
          'Interactive GameConfig preview validated against the real protocol schema',
        ],
      },
      {
        label: 'Tooling',
        tone: 'neutral',
        items: [
          'Validation pipeline: format, lint, typecheck, tests, builds, asset & repository sanity',
          'Browser verification via Playwright including axe accessibility scans',
          'CI (GitHub Actions), Docker packaging for the server, Cloudflare Pages deployment config',
          'PostgreSQL migrations infrastructure with explicit SQL files',
        ],
      },
    ],
  },
];
