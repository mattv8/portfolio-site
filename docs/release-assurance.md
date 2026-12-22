# Release assurance

Use the [production cutover checklist](../README.md#production-cutover-checklist) for deployment and the [protected résumé setup](../README.md#protected-résumé-setup) for runtime configuration and acceptance. The release operator records the results below.

## Evidence record

For each release or review, copy the relevant rows into a restricted operational record. Record the release commit and immutable image digest, date, operator, environment and actual hostname where applicable, result (pass, fail, pending or not applicable with reason), and a link to sanitized evidence. Record failures, remediation and retest links; do not mark a pending check as passed. Keep secrets, tokens, private résumé content, raw health data and sensitive logs out of the record and linked evidence.

| ID | Check and evidence to retain |
| --- | --- |
| ASSURE-01 | **PR gate:** confirm the required `gate` run for the commit succeeded, including the build and both `app/__tests__/e2e/resume-page.spec.ts` and `app/__tests__/e2e/film-resume.spec.ts` Playwright suites. Link the run and results. |
| ASSURE-02 | **Image:** confirm the production image inspection completed successfully before push, without real secrets or starting the application. Link the sanitized build run and image digest; investigate failures before release. |
| ASSURE-03 | **Runtime:** follow the cutover checklist and verify the deployed release and readiness, private runtime configuration, read-only data mount and file access. Record the observed release and sanitized result, not configuration values. |
| ASSURE-04 | **Edge and hostnames:** verify TLS, routing and legacy redirects for each actual apex and `www` hostname, including split-horizon DNS where used. Confirm the Turnstile widget and runtime allowlist match the hostnames actually served. Record hostnames and results. |
| ASSURE-04a | **Résumé privacy:** perform the protected résumé acceptance checks on each hostname, including unverified and verified requests, malformed and oversized requests, cache headers and intermediary caching. |
| ASSURE-05 | **Credential lifecycle:** review the inventory below at release and when access changes. Confirm that the metrics token can only read the required data. |
| ASSURE-06 | **Public data:** apply the field policy below before publishing or changing the schema. Record the data owner's acceptance and sanitized test evidence. |
| ASSURE-07 | **Signed release:** link the build and deployment runs. Confirm the deployed digest matches the signed and verified digest. |
| ASSURE-07a | **Recovery:** in an approved non-production environment with a previous image, exercise a failed readiness deployment. Record both digests and confirm restoration and readiness. First deployment has no previous image to restore. |
| ASSURE-07b | **Before legacy retirement:** keep this check pending until an authorized operator restores the off-box backups in an isolated location and verifies completeness, readability, ownership and timestamps. Record the backup reference, date and sanitized result. Image rollback does not restore data. |
| ASSURE-08 | **Provenance:** record the resolved `node:22-alpine` digest from the build, the commit containing `app/package-lock.json` and pinned workflow actions, and the release digest. Review upstream updates regularly and rebuild and requalify after updates. The base tag is mutable. |
| ASSURE-09 | **GitHub settings:** compare live rules with [rulesets](../.github/rulesets/) and the cutover checklist. Check the strict `gate`, fork approval, production branch restrictions, runner labels and runner access. Record deviations. |
| ASSURE-10 | **Evidence:** link each check to the tested revision and result. Update the references below when tests or controls move. |
| ASSURE-11 | **Architecture:** reconcile the boundaries below with changes to routes, storage and deployment. |
| ASSURE-12 | **Acceptance:** record pending items, owner decisions and recovery evidence with the release. |
| ASSURE-13 | **Standard:** review the scoped mappings below when controls or the selected ASVS version change. |

## What the image check covers

The [release workflow](../.github/workflows/deploy-production.yml) exports the commit's `app/` tree into a temporary directory and places a synthetic marker at private file and fixture paths. The [build exclusions](../app/.dockerignore) should keep those inputs out of the build. Before pushing, the workflow runs the [verifier](../app/scripts/verify-release.mjs) with networking disabled and no runtime data mount.

It requires `server.js`, public assets and static JavaScript chunks. It checks the final `/app` tree for known private file names outside dependencies, including any `.env` or `.env.*` file, scans `public`, `.next/static` and `.next/server/pages` for the marker, and checks image environment metadata for `INFLUX_TOKEN`, `TURNSTILE_SECRET_KEY`, `GOOGLE_HEALTH_CLIENT_SECRET` and `GOOGLE_HEALTH_REFRESH_TOKEN`. The canary inputs also include `.env.sync` and `data/running/running-archive.json`. This does not inspect older image layers or detect arbitrary secret values. When adding private inputs, update the exclusions, marker paths, verifier and [test cases](../app/__tests__/scripts/verify-release.test.ts) together.

## Control and test references

These are selected [OWASP ASVS 5.0.0 requirements](https://github.com/OWASP/ASVS/releases/tag/v5.0.0_release), with their minimum levels. The references show where to start verification, not compliance. Test paths are relative to [`app/__tests__/`](../app/__tests__/).

| Requirement | Evidence and remaining check |
| --- | --- |
| v5.0.0-2.2.1, v5.0.0-2.2.2 (L1) | [Server validation](../app/lib/resume-handler.ts) and [archive validation](../app/lib/running/archive-provider.ts): `api/resume.test.ts`, `api/film-resume.test.ts`, `api/api-routes.test.ts`. Recheck the input rules when formats change. |
| v5.0.0-13.3.1, v5.0.0-13.3.2 (L2) | [Image packaging](../docker/dockerfiles/Dockerfile.prod), `integration/ci-contracts.test.ts` and ASSURE-02 cover selected exclusions. Verify storage, permissions and retirement separately under ASSURE-05. |
| v5.0.0-14.2.2, v5.0.0-14.3.2 (L2) | [Response headers](../app/next.config.js) and both ASSURE-01 suites cover browser-facing cache directives. Confirm intermediary behavior under ASSURE-04a. |
| v5.0.0-16.5.1, v5.0.0-16.5.2 (L2) | `api/resume.test.ts`, `api/film-resume.test.ts` and `api/api-routes.test.ts` cover generic errors and dependency failures. Check operator logs separately without retaining sensitive payloads. |

## Credential metadata inventory

Keep one row per credential in a restricted inventory: purpose and system, owner, storage location or secret name, permitted access, creation or last rotation date, expiry or next review date, and revocation/rotation reference. Include the Harbor credentials, Cosign signing key and password, Turnstile secret and Influx token where used, and the Google Health OAuth client secret and refresh token held in the host's `.env.sync` (owner `root`, group `github-runner`, mode `0640`; the local copy from the authorize command is `0600`). Revoke the refresh token at the Google account's app permissions when access changes. Record access changes, rotate or revoke when ownership or access changes, and verify replacement before retiring the old credential. Never record values, private keys or secret-bearing screenshots.

## Public data policy

Public pages include résumé summaries. Turnstile verifies visitors, not identities: publish full details only if suitable for any visitor who completes the check. Keep source files and credentials private. For [server metrics](../app/lib/influx/server-metrics.ts), approve the displayed host names, availability and chart data before publication. Keep connection settings and raw query errors out of responses.

Running data is public; consent to publication must cover the actual archive and these fields, not just aggregate distance. The Google Health sync publishes automatically every 6 hours. It requests only the read-only activity and fitness and health metrics scopes, with no location scope, and it imports only run exercise types such as `RUNNING` and `TREADMILL`. No GPS coordinates, routes, polylines, route names or addresses are fetched, stored or published. The sync fetches exercises, heart-rate samples and 1-minute distance buckets from Google Health. It stores and publishes exact start times, heart-rate samples and derived pace and elapsed labels in the public archive, but not the raw distance buckets; record the owner's approval under ASSURE-06 before the first automatic sync. The canonical shape is [`app/types/running.ts`](../app/types/running.ts); the [archive projection](../app/lib/running/archive-provider.ts) selects the fields exposed by the repository. Public activity details include identifiers, date, time and timestamp, activity name and type, distance, duration, pace and calories; the summary also includes start time, activity date, formatted duration and pace, distances and calories. Enriched (schema v2) archives add these summary fields: `averageHeartRate`, `steps`, `cadenceSpm` and `elevationGainFeet`, which is a single total with no sea-level altitude or elevation profile. Detail chart data can expose elapsed labels (`elapsedLabels`), heart rate, pace derived from the 1-minute distance buckets (`pace`), blood oxygen (`spo2`) and temperature values. Detail responses also expose `heartRateZones` (time spent in each zone) and mile `splits`. The archive may carry an optional `schemaVersion`, where `2` marks enriched archives. List responses keep the new scalar summary fields, set `chartData` to null, and omit `heartRateZones` and `splits`, but that does not make detail telemetry private.

The owner must explicitly approve publication of these health and time fields, or remove/redact unapproved data before it reaches the public archive. Do not include location, routes, coordinates, credentials or additional private fields in the published archive. Reassess consent and the projection whenever types, ingestion or endpoints change; test both list and detail responses. The projection is not a substitute for reviewing source data or downstream caches.

## Architecture and boundaries

The current application is a Next.js Pages Router app in `app/`, built into a standalone Node.js image. Routes and APIs live in `app/pages/`, shared/server logic in `app/lib/`, and legacy routing in `app/proxy.ts`. Production runs as two separate Compose projects built from the same image. The `portfolio` site (`docker/docker-compose.prod.yml`, `compose.yaml` on the host) reads only `.env`, mounts runtime data read-only, and has no sync credentials. The running sync worker (`docker/docker-compose.sync.prod.yml`, project `portfolio-running-sync`, `compose.sync.yaml` on the host) runs `sync/run.ts`, reads only `.env.sync`, publishes no ports, has no `depends_on`, runs with a read-only root filesystem, drops all capabilities, and mounts only `data/running` read-write. The deploy workflow starts the worker only after the site passes readiness. A worker start failure produces a workflow warning and does not fail the deploy. A site rollback does not change the worker, and the site's readiness does not depend on the worker's health. Pangolin and DNS provide the external edge described in the cutover checklist. The legacy PHP service is a cutover source, not the current application architecture.
