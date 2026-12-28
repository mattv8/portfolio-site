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

`app/` contains the Next.js application: `pages/` has routes and APIs, `components/` has UI, `hooks/` has client hooks, `lib/` has shared and server logic, `sync/` has the Google Health running data sync, `proxy.ts` handles legacy routes, and `wasm/` contains AssemblyScript. `app/scripts/` contains build tools, and `docker/` contains the production Dockerfile, Compose file and environment example. Build hooks generate the landing manifest, optimized images and WASM.

Run `docker compose up --build` for the local hot-reload development stack at http://localhost:3000 (add `--renew-anon-volumes` when `app/package-lock.json` changes so the anonymous `node_modules` volume refreshes). It uses `docker/dockerfiles/Dockerfile.dev`, sample fixtures, and a mock Influx fallback in development. For production, build with `docker build -f docker/dockerfiles/Dockerfile.prod ./app`; `docker/docker-compose.prod.yml` is intended to run from the remote stack directory (`/opt/stacks/portfolio/compose.yaml`) with `.env` and `data/` beside it (as handled by `.github/workflows/deploy-production.yml`). CI runs in `.github/workflows/pr-ci.yml`.

### Protected résumé setup

Use the existing Turnstile widget configured as **Managed**, **Rest of World**, and for a general audience; turn pre-clearance off. In Cloudflare, authorize the actual deployed apex hostname and the actual `www` hostname only when both serve the page. Set `TURNSTILE_ALLOWED_HOSTNAMES` to exactly the same comma-separated hostnames, without schemes or ports; confirm the deployed values rather than assuming a domain. `TURNSTILE_SITE_KEY` is the public widget key. Supply `TURNSTILE_SECRET_KEY` only in private runtime environment configuration, never in an image, client bundle, or tracked file. See [Cloudflare's server-side validation documentation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).

The expected JSON shape is defined in `app/types/resume.ts`; IDs must use the `job-`, `project-`, and `edu-` prefixes for their respective entries. The fixture at `app/__tests__/fixtures/resume.sample.json` is synthetic. Local Compose binds that fixture read-only by default at `/run/portfolio/resume.json`. To use private data instead, set `PORTFOLIO_RESUME_FILE` in the local `.env` to the absolute path of an existing private host file; Compose will not create a missing source. For native development, set `RESUME_DATA_PATH` to an absolute private file path outside `app/`. Root `data/resume.json` and `app/data/resume.json` are ignored by Git and Docker build contexts, but keep other private paths outside the repository too. Never commit real résumé data.

In production, set `RESUME_DATA_PATH=/app/data/resume.json` and place the file at `/opt/stacks/portfolio/data/resume.json` in the existing read-only mount. Restrict the runtime `.env` to trusted operators. The production container runs as `1001:1001`; for example, use `root:1001` ownership and `0640` mode for the résumé file, with parent directories traversable by container UID/GID 1001. Do not place the secret or résumé in the image.

The film résumé uses the separate shape in `app/types/film-resume.ts`; its group IDs start with `film-group-`, video IDs contain exactly 11 YouTube ID characters, and project-group URLs must use HTTPS. The fixture at `app/__tests__/fixtures/film-resume.sample.json` is synthetic. Local Compose mounts it read-only by default; set `PORTFOLIO_FILM_RESUME_FILE` in local `.env` to an existing private host file to override it. For native development set `FILM_RESUME_DATA_PATH` to an absolute private path outside `app/`. Root `data/film-resume.json` and `app/data/film-resume.json` are excluded from Git and Docker build contexts; keep other private paths outside the repository.

In production, set `FILM_RESUME_DATA_PATH=/app/data/film-resume.json` and place the file at `/opt/stacks/portfolio/data/film-resume.json` in the existing read-only mount. Apply the same ownership and permissions as the personal résumé; never include the file in the image or commit real film data.

After deployment, check `/resume` and `/film` from each configured hostname: a visitor can complete verification and view each full résumé; with JavaScript disabled, the public summaries and fallbacks remain available. Confirm unverified requests to `/api/resume` and `/api/film-resume` do not return résumé data, that an accepted verification returns the respective gated response, and that responses including malformed or oversized requests carry `Cache-Control: private, no-store`. Check that no intermediary caches the gated responses. Do not include real keys or résumé content in verification logs.

## Running data sync

The worker in `docker/docker-compose.sync.prod.yml` refreshes the running archive that `/running` reads. It is its own Compose project, `portfolio-running-sync`, with the service `running-sync`. It runs `node sync/run.ts` from the production image every 6 hours and uses the Google Health API, because the Fitbit Web API was shut down on November 2, 2026. On the host, the file is `/opt/stacks/portfolio/compose.sync.yaml`; run its commands there with `-f compose.sync.yaml`.

Each sync fetches running exercises, their heart-rate samples and 1-minute distance buckets, merges them into the archive, and replaces the archive file in one step. The archive stores pace over time, heart-rate zone durations, mile splits, average heart rate, steps and cadence, and total elevation gain. It stores no GPS or location data. The site reloads the file when it changes, so it does not need a restart.

### One-time setup

Goal: create a credentials file for the sync on the Docker host.

Prerequisites:

- A Google Cloud project in Personal mode, created by the personal Google account that holds the runs.
- The Google Health API enabled for that project.
- An OAuth client of type Desktop app, downloaded as JSON. It needs no redirect URI; the authorize command uses a random local port.
- Node.js 22.18 or later on the machine that runs the authorize command.
- The account linked in the Google Health app. Otherwise authorization fails with `ACCOUNT_NOT_LINKED`.

Steps:

1. Run the authorize command from the repository root, and write the output outside the repository:

   ```sh
   node app/sync/authorize.ts <client-json-path> <output-env-path>
   ```

   Open the printed URL, sign in, and approve both read-only scopes. The command waits up to 10 minutes. It finishes only when both scopes and a refresh token are granted and the account identity check succeeds. It writes `GOOGLE_HEALTH_CLIENT_ID`, `GOOGLE_HEALTH_CLIENT_SECRET` and `GOOGLE_HEALTH_REFRESH_TOKEN` with mode 0600 and prints no credentials.

2. As root on the Docker host, install the output as `/opt/stacks/portfolio/.env.sync` with owner `root`, group `github-runner`, and mode 0640. The deploy runner account (`github-runner`) runs Compose and must read the file, as it does for `.env`:

   ```sh
   install -m 0640 -o root -g github-runner <output-env-path> /opt/stacks/portfolio/.env.sync
   ```

   The local output file keeps mode 0600.

3. Recreate `running-sync` so it reads the file. Compose requires `PORTFOLIO_IMAGE`, which the deploy workflow exports only during a deployment. For an existing worker, use its image (which can differ from the site after rollback):

   ```sh
   cd /opt/stacks/portfolio
   export PORTFOLIO_IMAGE="$(docker inspect --format '{{.Config.Image}}' portfolio-running-sync)"
   docker compose -f compose.sync.yaml up -d --force-recreate
   ```

   If the worker does not yet exist, use the running site image instead before the Compose command:

   ```sh
   export PORTFOLIO_IMAGE="$(docker inspect --format '{{.Config.Image}}' portfolio)"
   ```

The deploy workflow copies the sync Compose file to `compose.sync.yaml` and starts the worker only after the site passes readiness. If the worker fails to start, the workflow shows a warning and the deploy still succeeds. A site rollback does not change the worker. Without `.env.sync`, the worker stays idle and logs the names of the missing credentials.

### Manual run

To sync once, stop the scheduled worker first so it cannot race the one-off writer on the archive or its `.tmp` file. Export the running worker's image (it may differ from the site after a rollback), run it with `--once`, then start the worker again, even if the one-off fails:

```sh
cd /opt/stacks/portfolio
export PORTFOLIO_IMAGE="$(docker inspect --format '{{.Config.Image}}' portfolio-running-sync)"
docker compose -f compose.sync.yaml stop running-sync
docker compose -f compose.sync.yaml run --rm running-sync node sync/run.ts --once
docker compose -f compose.sync.yaml start running-sync
```

Add `--full` to force a full history re-sync (for example, `node sync/run.ts --once --full`), also stopping and restarting the worker as above. It fetches the whole exercise history again and does not delete older runs.

The command exits with 0 after a successful sync and with 1 after a failure. A one-off run writes its success marker to its own temporary storage, so the health status of `portfolio-running-sync` changes only after its next scheduled sync.

### Checking that it works

- `docker inspect --format '{{.State.Health.Status}}' portfolio-running-sync` reports `starting` during the first 15 minutes. It reports `unhealthy` when no successful sync has touched `/tmp/last-success` in the last 24 hours.
- From `/opt/stacks/portfolio`, export `PORTFOLIO_IMAGE="$(docker inspect --format '{{.Config.Image}}' portfolio-running-sync)"` before running `docker compose -f compose.sync.yaml logs running-sync`. It shows a `Sync complete` line with counts and duration, or the names of missing credentials. Logs contain no tokens or health values.
- On `/running`, "Activities last updated" shows the time of the last archive write.

### Re-authorizing

When Google revokes access, syncs fail, and the archive keeps its last data. Remove the app's access at `https://myaccount.google.com/permissions` if you want to revoke it yourself. Then run the authorize command again, install the new `.env.sync` as in step 2, and recreate `running-sync` as in step 3.

### What a sync changes

- When the archive has no run from an earlier sync, the first sync fetches the full exercise history. Later syncs fetch the last 30 days.
- Upgrading from a schema v1 archive triggers a one-time v2 backfill on the first sync. It fetches the full history without deleting existing runs and stamps the archive with `schemaVersion: 2`. Subsequent 6-hour runs then resume the 30-day incremental sync.
- Durations use Google Health's active (moving) time when it is provided, so pauses are excluded. Otherwise they run from start to end.
- A sync run that Google no longer returns is removed only if it started within the last 29 days. Older sync runs stay.
- To remove an older run, delete it in Google Health, export `PORTFOLIO_IMAGE="$(docker inspect --format '{{.Config.Image}}' portfolio-running-sync)"` from `/opt/stacks/portfolio`, stop the worker so it cannot write during the edit (`docker compose -f compose.sync.yaml stop running-sync`), back up the archive, remove its entry from `/opt/stacks/portfolio/data/running/running-archive.json`, keep the file valid JSON, and start the worker again (`docker compose -f compose.sync.yaml start running-sync`).
- Entries that were not created by the sync are never removed. A fetched run replaces an entry that starts within 60 seconds of it.
- If a sync returns no exercises at all, it removes nothing.

### Damaged archive

The sync reads the archive before it writes and refuses to overwrite a file it cannot parse. Syncs then fail, and `/api/health/ready` returns 503. To recover, copy a backup over `/opt/stacks/portfolio/data/running/running-archive.json`, keep it readable (mode 0644), and check that `http://127.0.0.1:3080/api/health/ready` returns 200. Use the host port set by `PORTFOLIO_HOST_PORT` if it is not 3080.

## Production cutover checklist

This checklist is for the operator after merge; it does not change infrastructure by itself.

1. For this public personal repository, set fork pull request approval to `all_external_contributors` and restrict the `production` environment to `master`. Register Buildserver1–4 with the `buildserver` runner label and Docker2 with the `portfolio-prod` runner label (each also needs `self-hosted`, `Linux`, and `X64`). Restrict runner access to the production deployment workflow; fork approval alone is not a substitute for runner access control. Configure the five production environment secrets `HARBOR_REGISTRY`, `HARBOR_USERNAME`, `HARBOR_PASSWORD`, `COSIGN_PRIVATE_KEY`, and `COSIGN_PASSWORD`, and install the matching root-owned public key at `/etc/portfolio/cosign.pub` (`0644 root:root`) on Docker2.
2. Record the live PHP timezone. Back up Hestia `fitbit_cache/`, `vault/`, `conf/config.local.php`, and `robots.txt` off-box, preserving mtimes and restricting access. On Docker2, create `/opt/stacks/portfolio/data/running/` owned by `1001:1001` with mode `0755`, and place Hestia's `running-archive.json` in it with mode `0644` before the first deploy; readiness requires an archive with at least one activity. Keep `/opt/stacks/portfolio/data/running-archive.json` as the rollback copy for the first deploy. Compose sets `RUNNING_ARCHIVE_PATH`, which overrides any value in `.env`.
3. Configure `/opt/stacks/portfolio/.env` on Docker2 (`10.10.0.101`) with runtime `INFLUX_URL`, `INFLUX_TOKEN`, `INFLUX_ORG`, `INFLUX_BUCKET`, and `PORTFOLIO_HOST_PORT=3080`, restricting access. The deployment workflow pushes an immutable Harbor digest and deploys the single `portfolio` Compose stack; failed readiness triggers rollback when a previous image exists.
4. Configure Pangolin for both apex and `www` to Docker2 port 3080. Verify valid TLS certificates for both before DNS changes because one-year HSTS is active. Confirm Pangolin/edge rate limits protect `POST /api/resume` and `POST /api/film-resume`, and origin port 3080 is not directly reachable from untrusted networks.
5. Flip public and split-horizon DNS according to the cutover plan. Verify the application, legacy redirects, `/api/health/ready`, and `/vault/` returning `410`. Before retiring legacy services, perform an approved isolated restore drill **from backups**, not live copies:
   - Keep the legacy Hestia backups listed in step 2 separate from the current stack inventory.
   - Restore `data/running/running-archive.json` (active archive), `data/running-archive.json` (previous flat rollback copy), `data/resume.json` and `data/film-resume.json` (private documents), `.env` and `.env.sync` (runtime configuration). Data is bind-mounted, while Compose reads the environment files.
   - Verify restored copies' readability, owners, modes, counts and mtimes; verify the correct release digest and readiness against the restored copy. Keep recovery evidence pending until an operator records it.

   Retire the legacy `/vault` service and Hestia vhosts only after backup and verification.

See the [agent release guide](.agents/release-assurance.md) for checks to run when reviewing a release or changing what the site publishes.
