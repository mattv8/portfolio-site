# Reviewing a portfolio release

Use this guide when preparing a release or changing a route, runtime configuration, image, or public data field. Start with the diff. Identify which checks apply, verify what you can from the repository and CI, and tell the operator which checks still need live access or approval.

For deployment steps, use the [production cutover checklist](../README.md#production-cutover-checklist). For résumé configuration and acceptance, use [protected résumé setup](../README.md#protected-résumé-setup). A request to review a release does not authorize deployment, credential rotation, or recovery drills.

## Report the evidence

Use the check IDs below in your handoff. In the restricted release record, include the commit, immutable image digest, date, operator, environment and actual hostname where applicable. Give each check a result and a link to sanitized evidence. A completed checklist alone is not evidence of a deployment.

- Use `pass` only for evidence from the revision under review.
- For `fail`, record what failed, the fix and the retest result.
- For `pending`, name the missing evidence or decision and who can provide it. Use `not applicable` only with a reason.

Keep secrets, tokens, private résumé content, raw health data and sensitive logs out of chat, commits and linked evidence.

## Select checks for the change

| ID | Check and evidence to retain |
| --- | --- |
| ASSURE-01 | **PR gate:** check the [CI workflow](../.github/workflows/pr-ci.yml) and link the `gate` run for the exact commit. Confirm the build and both `app/__tests__/e2e/resume-page.spec.ts` and `app/__tests__/e2e/film-resume.spec.ts` Playwright suites passed. Local tests alone do not establish the GitHub result. |
| ASSURE-02 | **Image:** confirm the production image inspection completed successfully before push, without real secrets or starting the application. Link the sanitized build run and image digest; investigate failures before release. |
| ASSURE-03 | **Runtime:** confirm `/api/health/ready` returned HTTP 200, `status: ready` and the expected release SHA. Verify private runtime configuration, the read-only site data mount and file access. Report the observed release, never configuration values. |
| ASSURE-04 | **Edge and hostnames:** verify TLS, routing and legacy redirects for each actual apex and `www` hostname, including split-horizon DNS where used. Confirm the Turnstile widget and runtime allowlist match the hostnames actually served. Record hostnames and results. |
| ASSURE-04a | **Résumé privacy:** perform the protected résumé acceptance checks on each hostname, including unverified and verified requests, malformed and oversized requests, cache headers and intermediary caching. |
| ASSURE-05 | **Credential lifecycle:** review the inventory below at release and when access changes. Confirm that the metrics token can only read the required data. |
| ASSURE-06 | **Public data:** apply the field policy below before publishing or changing the schema. Record the data owner's acceptance and sanitized test evidence. |
| ASSURE-07 | **Signed release:** link the build and deployment runs. Confirm the deployed digest matches the signed and verified digest. |
| ASSURE-07a | **Recovery:** use an approved non-production drill to verify rollback after failed readiness. Record both digests, the restored image and readiness. On first deployment, note that no previous image exists. |
| ASSURE-07b | **Before legacy retirement:** keep this check pending until an authorized operator restores the off-box backups in an isolated location and verifies completeness, readability, ownership and timestamps. Record the backup reference, date and sanitized result. Image rollback does not restore data. |
| ASSURE-08 | **Provenance:** record the resolved `node:22-alpine` digest from the build, the commit containing `app/package-lock.json` and pinned workflow actions, and the release digest. Review upstream updates regularly and rebuild and requalify after updates. The base tag is mutable. |
| ASSURE-09 | **GitHub settings:** compare live rules with [rulesets](../.github/rulesets/) and the cutover checklist. Check the strict `gate`, fork approval, production branch restrictions, runner labels and runner access. Record deviations. |
| ASSURE-10 | **Evidence:** link each check to the tested revision and result. Update the references below when tests or controls move. |
| ASSURE-11 | **Architecture:** reconcile the boundaries below with changes to routes, storage and deployment. |
| ASSURE-12 | **Acceptance:** record pending items, owner decisions and recovery evidence with the release. |
| ASSURE-13 | **Standard:** review the scoped mappings below when controls or the selected ASVS version change. |

## Check image contents (ASSURE-02)

When you add a private input, update the [build exclusions](../app/.dockerignore), [workflow marker paths](../.github/workflows/deploy-production.yml), [verifier](../app/scripts/verify-release.mjs) and [tests](../app/__tests__/scripts/verify-release.test.ts) together. Use synthetic data only.

Check the pre-push run against these expectations:

- The workflow builds from the commit's `app/` tree with synthetic markers at private file and fixture paths, including `.env.sync` and `data/running/running-archive.json`. The verifier runs without network access or a runtime data mount.
- The final `/app` tree contains `server.js`, public assets and static JavaScript chunks. It excludes known private filenames outside dependencies, including `.env` and `.env.*`. The marker must not appear in `public`, `.next/static` or `.next/server/pages`.
- Image environment metadata excludes `INFLUX_TOKEN`, `TURNSTILE_SECRET_KEY`, `GOOGLE_HEALTH_CLIENT_SECRET` and `GOOGLE_HEALTH_REFRESH_TOKEN`.

Do not claim this check covers earlier image layers or arbitrary secret values.

## Control and test references

These are selected [OWASP ASVS 5.0.0 requirements](https://github.com/OWASP/ASVS/releases/tag/v5.0.0_release), with their minimum levels. The references show where to start verification, not compliance. Test paths are relative to [`app/__tests__/`](../app/__tests__/).

| Requirement | Evidence and remaining check |
| --- | --- |
| v5.0.0-2.2.1, v5.0.0-2.2.2 (L1) | [Server validation](../app/lib/resume-handler.ts) and [archive validation](../app/lib/running/archive-provider.ts): `api/resume.test.ts`, `api/film-resume.test.ts`, `api/api-routes.test.ts`. Recheck the input rules when formats change. |
| v5.0.0-13.3.1, v5.0.0-13.3.2 (L2) | [Image packaging](../docker/dockerfiles/Dockerfile.prod), `integration/ci-contracts.test.ts` and ASSURE-02 cover selected exclusions. Verify storage, permissions and retirement separately under ASSURE-05. |
| v5.0.0-14.2.2, v5.0.0-14.3.2 (L2) | [Response headers](../app/next.config.js) and both ASSURE-01 suites cover browser-facing cache directives. Confirm intermediary behavior under ASSURE-04a. |
| v5.0.0-16.5.1, v5.0.0-16.5.2 (L2) | `api/resume.test.ts`, `api/film-resume.test.ts` and `api/api-routes.test.ts` cover generic errors and dependency failures. Check operator logs separately without retaining sensitive payloads. |

## Review credential metadata (ASSURE-05)

Check the restricted inventory for Harbor credentials, the Cosign signing key and password, and the Google Health OAuth client secret and refresh token. Include the Turnstile secret and Influx token where used. Each entry needs a purpose, system, owner, storage location or secret name, permitted access, creation or rotation date, expiry or next review date, and rotation or revocation reference.

Verify the host's `.env.sync` ownership (`root:github-runner`) and mode (`0640`). The local authorization output should be `0600`. Record ownership or access changes and confirm the operator rotates or revokes affected credentials. Verify replacements before retiring old credentials. Google refresh tokens can be revoked through the account's app permissions. Never collect credential values, private keys or screenshots containing them.

## Review public data (ASSURE-06)

Treat résumé summaries as public. Turnstile does not verify identity, so confirm the owner accepts showing full details to anyone who completes the check. Keep source files and credentials private. For [server metrics](../app/lib/influx/server-metrics.ts), confirm owner approval for displayed hostnames, availability and chart data. Keep connection settings and raw query errors out of responses.

Before the first automatic Google Health sync, confirm explicit owner approval for the actual public archive, including exact times and health fields. Approval for aggregate distance alone is insufficient. The worker publishes every six hours. If ingestion, types or endpoints change, compare [the schema](../app/types/running.ts) with [the archive projection](../app/lib/running/archive-provider.ts), test both response shapes and recheck consent.

- **Ingestion:** use only read-only activity and fitness and health metrics scopes. Import only runs (including `RUNNING` and `TREADMILL`). Fetch exercises, heart-rate samples and one-minute distance buckets. Derive pace from the buckets without storing or publishing the raw buckets. Never request location access or fetch, store or publish coordinates, routes, polylines, route names or addresses.
- **Summary:** check dates, start times, distances, formatted duration, pace and calories. The optional `schemaVersion` value `2` identifies enriched archives with `averageHeartRate`, `steps`, `cadenceSpm` and `elevationGainFeet` (a total, not an altitude or elevation profile).
- **List:** retain scalar summaries, set `chartData` to `null`, and omit `heartRateZones` and `splits`.
- **Detail:** check identifiers, date, time, timestamp, activity name and type, distance, duration, pace and calories. Review `elapsedLabels`, heart-rate samples, `pace`, `spo2`, temperature, `heartRateZones` and mile `splits` as public data even when absent from lists.

Review source data, API responses and downstream caches. Remove or redact unapproved fields before they reach the archive.

## Trace runtime boundaries (ASSURE-11)

Start in the Next.js Pages Router: [routes and APIs](../app/pages/), [shared and server logic](../app/lib/) and [legacy routing](../app/proxy.ts). The old PHP service is a cutover source. For external routing, check Pangolin and DNS against the cutover checklist.

Verify that both Compose projects use the same standalone Node.js release image while keeping their permissions separate:

- [Site](../docker/docker-compose.prod.yml) (`portfolio`, host `compose.yaml`): only `.env`, read-only runtime data and no sync credentials.
- [Worker](../docker/docker-compose.sync.prod.yml) (`portfolio-running-sync`, host `compose.sync.yaml`): `sync/run.ts`, only `.env.sync`, no published ports or `depends_on`, read-only root filesystem, all capabilities dropped and write access only to `data/running`.

Check worker startup separately. The workflow starts it after site readiness and reports startup failure as a warning. A successful deployment does not prove that sync is healthy, and rolling back the site does not roll back the worker.
