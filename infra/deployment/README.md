# Deployment

## Target architecture

```
            Cloudflare Pages                 Cloudflare Pages
            website (static)                 game client (static)
                   │                               │
                   └───────────────┬───────────────┘
                                   │  HTTPS / WSS
                                   ▼
                            Render web service
                          Go server (single instance)
                                   │
                            SQLite file
                        (ephemeral, /tmp)
```

The two frontends are static and deploy independently of the server. The
server is the only stateful surface: one instance, one SQLite file. Redis,
Kubernetes and a separate realtime cluster are not deployed.

## Natural URLs

No custom domains are attached yet. The platform-assigned names are used:

| Surface     | URL                                         |
| ----------- | ------------------------------------------- |
| Website     | `https://highjack-web.pages.dev`            |
| Game client | `https://highjack-game.pages.dev`           |
| Server      | `https://highjack-server-7bhq.onrender.com` |

The `pages.dev` and `onrender.com` names are global, so Render suffixed the
service name (`highjack-server-7bhq`). Every name in this table is
configurable without touching code:

| Value                   | Where it lives                                                                  |
| ----------------------- | ------------------------------------------------------------------------------- |
| Web/game project names  | GitHub repository variables `CLOUDFLARE_WEB_PROJECT`, `CLOUDFLARE_GAME_PROJECT` |
| Game client URL         | GitHub repository variable `HIGHJACK_GAME_URL`                                  |
| Server URL              | GitHub repository variable `HIGHJACK_SERVER_URL`                                |
| Server service id       | GitHub secret `RENDER_SERVICE_ID`                                               |
| Allowed browser origins | `HIGHJACK_ALLOWED_ORIGINS` in the Render dashboard                              |

## Configuration matrix

| Where          | Variable                                           | Purpose                                           |
| -------------- | -------------------------------------------------- | ------------------------------------------------- |
| Website build  | `PUBLIC_GAME_URL` (GitHub var `HIGHJACK_GAME_URL`) | Link from `/game` to the deployed client          |
| Game build     | `VITE_HIGHJACK_SERVER`                             | Server origin compiled into the client            |
| Server runtime | `HIGHJACK_ENV=production`                          | Strict origin checking, JSON errors               |
| Server runtime | `HIGHJACK_DATABASE_PATH=/tmp/highjack.sqlite`      | Ephemeral SQLite file                             |
| Server runtime | `HIGHJACK_MIGRATIONS_DIR=/migrations`              | Migrations shipped in the image                   |
| Server runtime | `HIGHJACK_ALLOWED_ORIGINS`                         | Exact web + game origins, comma-separated         |
| Server runtime | `PORT` (injected by Render)                        | The server binds it when `HIGHJACK_ADDR` is unset |

## One-time setup

These steps need account access. Nothing here is automated by the repository.

### 1. Cloudflare (account: justanaleis@gmail.com)

```sh
bunx wrangler login
bunx wrangler pages project create highjack-web --production-branch main
bunx wrangler pages project create highjack-game --production-branch main
bunx wrangler whoami                             # prints the account id
```

Create an API token with **Account → Cloudflare Pages → Edit** in the
Cloudflare dashboard. The account id is shown in the dashboard sidebar.

### 2. Render (same email, GitHub connected to `analeis/HighJack`)

1. Create a Blueprint from this repository. Render reads `render.yaml` and
   creates one Docker web service and the environment variables it declares.
2. Set `HIGHJACK_ALLOWED_ORIGINS` in the service dashboard once the two
   `pages.dev` origins exist, for example:
   `https://highjack-web.pages.dev,https://highjack-game.pages.dev`.
3. Copy the service id (`srv-…`) from the dashboard.
4. Create an API key under Account Settings → API Keys.

The service runs on Render's free plan. There is no persistent disk on
purpose: a match lives for one game, and the server marks leftover matches
interrupted when it restarts. Free instances spin down when idle, so the first
request after a quiet period pays a cold start; during a game with connected
players the instance stays up. Switch to `plan: starter` if always-on latency
matters later.

### 3. GitHub (`analeis/HighJack`)

```sh
gh variable set HIGHJACK_SERVER_URL --body "https://highjack-server-7bhq.onrender.com"
gh variable set HIGHJACK_GAME_URL --body "https://highjack-game.pages.dev"
gh variable set CLOUDFLARE_WEB_PROJECT --body "highjack-web"
gh variable set CLOUDFLARE_GAME_PROJECT --body "highjack-game"

gh secret set CLOUDFLARE_API_TOKEN
gh secret set CLOUDFLARE_ACCOUNT_ID
gh secret set RENDER_API_KEY
gh secret set RENDER_SERVICE_ID
```

Create a `production` environment (Settings → Environments) if you want a
deployment approval gate. The three workflows use it.

## Deploying

The workflows are `.github/workflows/deploy-web.yml`, `deploy-game.yml` and
`deploy-server.yml`. Each runs on a `v*` tag push or manually from the Actions
tab.

Order for a first deploy:

1. **Deploy server** → note its `onrender.com` URL.
2. Set `HIGHJACK_SERVER_URL` and deploy the **game client** → note its
   `pages.dev` URL.
3. Set `HIGHJACK_GAME_URL` and `HIGHJACK_ALLOWED_ORIGINS` (the two Pages
   origins, on Render).
4. Deploy the **website**.

A tag deploy is the normal path: the tag points at a certified commit, so the
artifact is the one the report names. `workflow_dispatch` exists for the first
deploy, before a tag has been pushed.

## Operational notes

- **One instance, always.** The boot sweep marks prior matches interrupted
  without instance scoping; a second server against the same database is
  unsupported. Do not scale the Render service.
- **Ephemeral storage.** SQLite lives at `/tmp/highjack.sqlite` on the
  instance filesystem. A restart, redeploy or spin-down discards it; live
  matches end and are marked interrupted on boot. That is the intended
  single-game lifecycle, not a data-loss bug. Finished history is not durable.
- **No backups by design.** Nothing on the server is meant to outlive a game.
  If match history ever becomes valuable, that is a new requirement and needs
  a persistent disk plus an export policy.
- **CORS.** In production an unset allow-list admits no browser origin. Set
  both the website and game origins exactly (`scheme://host`, no path).
- **Diagnostics.** With `HIGHJACK_DIAGNOSTICS_TOKEN` set, `/_diag/` serves the
  embedded console (user `admin`, the token as password) with Overview, Matches
  and Logs tabs. It exposes live match summaries and a bounded in-memory log
  window, nothing else. Keep the token in the Render dashboard, never in the
  repository, and rotate it like any credential.
- **Rollback.** Cloudflare keeps previous deployments per project; Render keeps
  deploy history. Roll each surface back independently.

## Local checks

```sh
bun run build:web
bun run build:game
docker build -f infra/docker/Dockerfile.server \
  --build-arg VERSION="$(cat VERSION)" \
  --build-arg COMMIT="$(git rev-parse --short HEAD)" \
  -t highjack-server .
```

The Cloudflare configs are `infra/cloudflare/wrangler.toml` (website) and
`infra/cloudflare/wrangler.game.toml` (game client). The Render service is
defined by `render.yaml` at the repository root.
