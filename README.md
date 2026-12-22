# Portfolio

![Portfolio Screenshot](Screenshot.png)

Next.js Pages Router portfolio with a standalone Node.js production image.

## Development

Use Node.js 22 (`.nvmrc`), run `npm --prefix app ci`, then:

- `npm run dev` starts the development server.
- `npm run check:ci` generates assets, lints, and typechecks.
- `npm test` runs unit tests.
- `npm run build` builds the standalone application.
- `npm run test:e2e` runs Playwright tests; first run `npm run build` for the standalone build and `npx --prefix app playwright install chromium` for Playwright Chromium.

`app/` contains the Next.js application: `pages/` has routes and APIs, `components/` has UI, `hooks/` has client hooks, `lib/` has shared and server logic, `proxy.ts` handles legacy routes, and `wasm/` contains AssemblyScript. `app/scripts/` contains build tools, and `docker/` contains the production Dockerfile, Compose file and environment example. Build hooks generate the landing manifest, optimized images and WASM.

Run `docker compose up --build` for the local hot-reload development stack at http://localhost:3000 (add `--renew-anon-volumes` when `app/package-lock.json` changes so the anonymous `node_modules` volume refreshes). It uses `docker/dockerfiles/Dockerfile.dev`, sample fixtures, and a mock Influx fallback in development. For production, build with `docker build -f docker/dockerfiles/Dockerfile.prod ./app`; `docker/docker-compose.prod.yml` is intended to run from the remote stack directory (`/opt/stacks/portfolio/compose.yaml`) with `.env` and `data/` beside it (as handled by `.github/workflows/deploy-production.yml`). CI runs in `.github/workflows/pr-ci.yml`.

### Protected résumé setup

Use the existing Turnstile widget configured as **Managed**, **Rest of World**, and for a general audience; turn pre-clearance off. In Cloudflare, authorize the actual deployed apex hostname and the actual `www` hostname only when both serve the page. Set `TURNSTILE_ALLOWED_HOSTNAMES` to exactly the same comma-separated hostnames, without schemes or ports; confirm the deployed values rather than assuming a domain. `TURNSTILE_SITE_KEY` is the public widget key. Supply `TURNSTILE_SECRET_KEY` only in private runtime environment configuration, never in an image, client bundle, or tracked file. See [Cloudflare's server-side validation documentation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).

The expected JSON shape is defined in `app/types/resume.ts`; IDs must use the `job-`, `project-`, and `edu-` prefixes for their respective entries. The fixture at `app/__tests__/fixtures/resume.sample.json` is synthetic. Local Compose binds that fixture read-only by default at `/run/portfolio/resume.json`. To use private data instead, set `PORTFOLIO_RESUME_FILE` in the local `.env` to the absolute path of an existing private host file; Compose will not create a missing source. For native development, set `RESUME_DATA_PATH` to an absolute private file path outside `app/`. Root `data/resume.json` and `app/data/resume.json` are ignored by Git and Docker build contexts, but keep other private paths outside the repository too. Never commit real résumé data.

In production, set `RESUME_DATA_PATH=/app/data/resume.json` and place the file at `/opt/stacks/portfolio/data/resume.json` in the existing read-only mount. Restrict the runtime `.env` to trusted operators. The production container runs as `1001:1001`; for example, use `root:1001` ownership and `0640` mode for the résumé file, with parent directories traversable by container UID/GID 1001. Do not place the secret or résumé in the image.

The film résumé uses the separate shape in `app/types/film-resume.ts`; its group IDs start with `film-group-`, video IDs contain exactly 11 YouTube ID characters, and project-group URLs must use HTTPS. The fixture at `app/__tests__/fixtures/film-resume.sample.json` is synthetic. Local Compose mounts it read-only by default; set `PORTFOLIO_FILM_RESUME_FILE` in local `.env` to an existing private host file to override it. For native development set `FILM_RESUME_DATA_PATH` to an absolute private path outside `app/`. Root `data/film-resume.json` and `app/data/film-resume.json` are excluded from Git and Docker build contexts; keep other private paths outside the repository.

In production, set `FILM_RESUME_DATA_PATH=/app/data/film-resume.json` and place the file at `/opt/stacks/portfolio/data/film-resume.json` in the existing read-only mount. Apply the same ownership and permissions as the personal résumé; never include the file in the image or commit real film data.

After deployment, check `/resume` and `/film` from each configured hostname: a visitor can complete verification and view each full résumé; with JavaScript disabled, the public summaries and fallbacks remain available. Confirm unverified requests to `/api/resume` and `/api/film-resume` do not return résumé data, that an accepted verification returns the respective gated response, and that responses including malformed or oversized requests carry `Cache-Control: private, no-store`. Check that no intermediary caches the gated responses. Do not include real keys or résumé content in verification logs.

## Production cutover checklist

This checklist is for the operator after merge; it does not change infrastructure by itself.

1. For this public personal repository, set fork pull request approval to `all_external_contributors` and restrict the `production` environment to `master`. Register Buildserver1–4 with the `buildserver` runner label and Docker2 with the `portfolio-prod` runner label (each also needs `self-hosted`, `Linux`, and `X64`). Restrict runner access to the production deployment workflow; fork approval alone is not a substitute for runner access control. Configure the five production environment secrets `HARBOR_REGISTRY`, `HARBOR_USERNAME`, `HARBOR_PASSWORD`, `COSIGN_PRIVATE_KEY`, and `COSIGN_PASSWORD`, and install the matching root-owned public key at `/etc/portfolio/cosign.pub` (`0644 root:root`) on Docker2.
2. Record the live PHP timezone. Back up Hestia `fitbit_cache/`, `vault/`, `conf/config.local.php`, and `robots.txt` off-box, preserving mtimes and restricting access. Place Hestia's `running-archive.json` at `/opt/stacks/portfolio/data/running-archive.json` on Docker2 with mode `0644`.
3. Configure `/opt/stacks/portfolio/.env` on Docker2 (`10.10.0.101`) with runtime `INFLUX_URL`, `INFLUX_TOKEN`, `INFLUX_ORG`, `INFLUX_BUCKET`, and `PORTFOLIO_HOST_PORT=3080`, restricting access. The deployment workflow pushes an immutable Harbor digest and deploys the single `portfolio` Compose stack; failed readiness triggers rollback when a previous image exists.
4. Configure Pangolin for both apex and `www` to Docker2 port 3080. Verify valid TLS certificates for both before DNS changes because one-year HSTS is active. Confirm Pangolin/edge rate limits protect `POST /api/resume` and `POST /api/film-resume`, and origin port 3080 is not directly reachable from untrusted networks.
5. Flip public and split-horizon DNS according to the cutover plan. Verify the application, legacy redirects, `/api/health/ready`, and `/vault/` returning `410`. Before retiring legacy services, perform an isolated restore drill for the legacy Hestia backups and the current stack's `data/*.json` and `.env`: restore both **from backups** into an isolated test directory, not from live copies. `data/*.json` is bind-mounted into the container, while `.env` is read by Compose and not mounted. Verify readability, counts, permissions, and timestamps of the restored copies. Retire the legacy `/vault` service and Hestia vhosts only after backup and verification.

For ongoing release checks, privacy decisions, and evidence records, see the [release assurance register](docs/release-assurance.md). Its operator checks supplement this cutover checklist; neither records a completed deployment by itself.
