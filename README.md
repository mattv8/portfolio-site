# Portfolio

![Portfolio Screenshot](Screenshot.png)

Next.js Pages Router portfolio with a standalone Node.js production image.

## Development

Use Node.js 22 (`.nvmrc`), run `npm --prefix app ci`, then:

- `npm run dev` starts the development server.
- `npm run check:ci` generates assets, lints, and typechecks.
- `npm test` runs unit tests.
- `npm run build` builds the standalone application.
- `npm run test:e2e` runs Playwright tests.

`app/` contains the Next.js application: `pages/` has routes and APIs, `components/` has UI, `hooks/` has client hooks, `lib/` has shared and server logic, `proxy.ts` handles legacy routes, and `wasm/` contains AssemblyScript. `app/scripts/` contains build tools, root `scripts/` contains the offline archive exporter, and `docker/` contains the production Dockerfile, Compose file and environment example. Build hooks generate the landing manifest, optimized images and WASM.

Run `docker compose up --build` for the local hot-reload development stack at http://localhost:3000 (add `--renew-anon-volumes` when `app/package-lock.json` changes so the anonymous `node_modules` volume refreshes). It uses `docker/dockerfiles/Dockerfile.dev`, sample fixtures, and a mock Influx fallback in development. For production, build with `docker build -f docker/dockerfiles/Dockerfile.prod ./app`; `docker/docker-compose.prod.yml` is intended to run from the remote stack directory (`/opt/stacks/portfolio/compose.yaml`) with `.env` and `data/` beside it (as handled by `.github/workflows/deploy-production.yml`). CI runs in `.github/workflows/pr-ci.yml`.

## Offline Fitbit archive

Back up the legacy cache and record the live PHP timezone first. Export from the offline backup, with the passphrase provided through the named environment variable:

```sh
node scripts/export-fitbit-archive.mjs --cache-dir <backup>/fitbit_cache --key-env FITBIT_CACHE_KEY --timezone <PHP_TZ> --out /tmp/running-archive.json
```

The archive is intended for read-only mounting; keep the backup and key private.

## Production cutover checklist

This checklist is for the operator after merge; it does not change infrastructure by itself.

1. Require approval for all external-contributor fork PRs. Register ephemeral GitHub runners labeled `self-hosted`, `Linux`, `X64`, `buildserver`; restrict the `buildserver` runner group access policy to `deploy-production.yml` on `refs/heads/master`. If the GitHub plan cannot enforce workflow-level runner restrictions, move privileged deployment to a private repository. Fork approval and ephemeral runners alone are not substitutes for runner access control. Restrict the `production` environment to `master`. Configure `HARBOR_REGISTRY`, `HARBOR_USERNAME`, `HARBOR_PASSWORD`, `DOCKER2_DEPLOY_HOST`, `DOCKER2_DEPLOY_USER`, `DOCKER2_SSH_KEY`, and `DOCKER2_KNOWN_HOSTS` as environment secrets.
2. Record the live PHP timezone. Back up Hestia `fitbit_cache/`, `vault/`, `conf/config.local.php`, and `robots.txt` off-box, preserving mtimes and restricting access. Export the archive and place it at `/opt/stacks/portfolio/data/running-archive.json` on Docker2, readable by UID 1001.
3. Configure `/opt/stacks/portfolio/.env` on Docker2 (`10.10.0.101`) with runtime `INFLUX_URL`, `INFLUX_TOKEN`, `INFLUX_ORG`, `INFLUX_BUCKET`, and `PORTFOLIO_HOST_PORT=3080`, restricting access. The deployment workflow pushes an immutable Harbor digest and deploys the single `portfolio` Compose stack; failed readiness triggers rollback when a previous image exists.
4. Configure Pangolin for both apex and `www` to Docker2 port 3080. Verify valid TLS certificates for both before DNS changes because one-year HSTS is active.
5. Flip public and split-horizon DNS according to the cutover plan. Verify the application, legacy redirects, `/api/health/ready`, and `/vault/` returning `410`. Retire the legacy `/vault` service and Hestia vhosts only after backup and verification.
