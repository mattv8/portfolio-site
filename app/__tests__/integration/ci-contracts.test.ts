import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parse } from 'yaml';

const repoRoot = resolve(__dirname, '../../..');
const text = (path: string) => readFileSync(resolve(repoRoot, path), 'utf8');
const yaml = (path: string) => parse(text(path));

test('required CI gate is secretless, hosted and pinned', () => {
  const serializer = JSON.parse(text('.github/merge-serializer.json'));
  const rules = JSON.parse(text('.github/rulesets/required-ci.json'));
  const source = text('.github/workflows/pr-ci.yml');
  const workflow = yaml('.github/workflows/pr-ci.yml');
  expect(existsSync(resolve(repoRoot, '.github/workflows/ci.yml'))).toBe(false);
  expect(workflow.name).toBe(serializer.ci_workflow);
  expect(workflow.name).toBe('CI');
  expect(serializer.required_checks).toContain('gate');
  expect(rules.rules[0].parameters.required_status_checks[0].context).toBe('gate');
  expect(workflow.jobs.gate['runs-on']).toBe('ubuntu-24.04');
  expect(workflow.jobs.gate['timeout-minutes']).toBe(15);
  expect(workflow.on.pull_request.paths).toBeUndefined();
  expect(workflow.on.push.paths).toBeUndefined();
  expect(source).not.toMatch(/secrets\./i);
  expect(workflow.jobs.gate.steps.find((step: { with?: { 'cache-dependency-path'?: string } }) =>
    step.with?.['cache-dependency-path'])?.with['cache-dependency-path']).toBe('app/package-lock.json');
  expect(source).toContain('npm --prefix app ci');
  expect(workflow.jobs.gate.steps.map((step: { uses?: string }) => step.uses).filter(Boolean)).toEqual([
    'actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683',
    'actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020',
  ]);
  for (const step of workflow.jobs.gate.steps) {
    if (step.uses) expect(step.uses).toMatch(/@[a-f0-9]{40}$/);
  }
});

test('pull request edits do not rerun CI', () => {
  const workflow = yaml('.github/workflows/pr-ci.yml');
  expect(workflow.on.pull_request.types).toEqual(['opened', 'reopened', 'synchronize']);
});

test('required CI gate runs both full résumé browser suites after the build', () => {
  const steps = yaml('.github/workflows/pr-ci.yml').jobs.gate.steps as Array<{
    run?: string;
    if?: string;
    'continue-on-error'?: boolean;
  }>;
  const commands = [
    'npm run build',
    'npm --prefix app exec -- playwright install --with-deps chromium',
    'npm --prefix app run test:e2e -- __tests__/e2e/resume-page.spec.ts __tests__/e2e/film-resume.spec.ts',
  ];
  const indices = commands.map((command) => steps.findIndex((step) => step.run === command));
  expect(indices[0]).toBeGreaterThanOrEqual(0);
  expect(indices[1]).toBeGreaterThan(indices[0]);
  expect(indices[2]).toBeGreaterThan(indices[1]);
  for (const index of indices) {
    expect(steps[index].if).toBeUndefined();
    expect(steps[index]['continue-on-error']).toBeUndefined();
  }
});

test('local smoke selection matches both CI browser invocations in order', () => {
  const steps = yaml('.github/workflows/pr-ci.yml').jobs.gate.steps as Array<{ run?: string }>;
  const prefix = 'npm --prefix app run test:e2e -- ';
  const ciSpecs = steps.filter((step) => step.run?.startsWith(prefix))
    .flatMap((step) => step.run!.slice(prefix.length).trim().split(/\s+/));
  const smoke = JSON.parse(text('app/package.json')).scripts['test:e2e:smoke'] as string;
  expect(ciSpecs).toHaveLength(6);
  expect(smoke.split(/\s+/).slice(0, 2)).toEqual(['playwright', 'test']);
  expect(smoke.split(/\s+/).slice(2)).toEqual(ciSpecs);
});

test('deployment triggers and job dependencies are explicit', () => {
  const workflow = yaml('.github/workflows/deploy-production.yml');
  expect(Object.keys(workflow.on).sort()).toEqual(['push', 'workflow_dispatch']);
  expect(workflow.on.push.branches).toEqual(['master']);
  expect(workflow.on.workflow_dispatch).toBeNull();
  expect(Object.keys(workflow.jobs).sort()).toEqual(['build-and-push', 'deploy-docker2']);
  expect(workflow.jobs['build-and-push'].needs).toBeUndefined();
  expect(workflow.jobs['deploy-docker2'].needs).toBe('build-and-push');
});

test('deployment is master-only and has isolated cleanup and rollback', () => {
  const source = text('.github/workflows/deploy-production.yml');
  const workflow = yaml('.github/workflows/deploy-production.yml');
  expect(workflow.on.pull_request).toBeUndefined();
  expect(workflow.on.pull_request_target).toBeUndefined();
  expect(workflow.on.push.branches).toEqual(['master']);
  expect(Object.keys(workflow.on).sort()).toEqual(['push', 'workflow_dispatch']);
  for (const job of Object.values(workflow.jobs) as Array<{
    if: string;
    environment: string;
    steps: Array<{ if?: string }>;
  }>) {
    expect(job.if).toContain("github.ref == 'refs/heads/master'");
    expect(job.environment).toBe('production');
    expect(job.steps.some((step) => step.if === 'always()')).toBe(true);
  }
  const buildJob = workflow.jobs['build-and-push'];
  const deployJob = workflow.jobs['deploy-docker2'];
  expect(buildJob['runs-on']).toEqual(['self-hosted', 'Linux', 'X64', 'buildserver']);
  expect(deployJob['runs-on']).toEqual(['self-hosted', 'Linux', 'X64', 'portfolio-prod']);
  expect(deployJob.needs).toBe('build-and-push');
  const build = buildJob.steps.find((step: { id?: string }) => step.id === 'image').run;
  expect(build).toContain('docker/dockerfiles/Dockerfile.prod');
  expect(build).toContain('"$BUILD_CONTEXT/data/running"');
  expect(build).toContain('.env.sync');
  expect(build).toContain('data/running/running-archive.json');
  expect(build).toContain('git archive "${GITHUB_SHA}:app" | tar -C "$BUILD_CONTEXT" -xf -');
  expect(build).toMatch(/docker build .* "\$BUILD_CONTEXT"$/m);
  expect(source).toContain('docker/docker-compose.prod.yml');
  expect(build).toContain('DIGEST="${PUSHED_REF#*@}"');
  expect(build).toContain('[[ "$DIGEST" =~ ^sha256:[0-9a-f]{64}$ ]]');
  expect(build).toContain('cosign sign --timeout 2m --yes --key env://COSIGN_PRIVATE_KEY "${REGISTRY}/private-library/portfolio@${DIGEST}"');
  expect(build.match(/echo "image_digest=.*" >> "\$GITHUB_OUTPUT"/g)).toEqual(['echo "image_digest=$DIGEST" >> "$GITHUB_OUTPUT"']);
  for (const job of [buildJob, deployJob]) {
    const uses = job.steps.map((step: { uses?: string }) => step.uses).filter(Boolean);
    expect(uses).toContain('sigstore/cosign-installer@881c63bd87e38389154debd8331404ce7ca8a3ab');
  }
  expect(deployJob.steps.find((step: { name?: string }) => step.name === 'Deploy immutable image').env).toMatchObject({
    REGISTRY: '${{ secrets.HARBOR_REGISTRY }}', IMAGE_DIGEST: '${{ needs.build-and-push.outputs.image_digest }}',
  });
  expect(source).toContain('NEW_IMAGE="${REGISTRY}/private-library/portfolio@${IMAGE_DIGEST}"');
  expect(source).toContain('[[ "$IMAGE_DIGEST" =~ ^sha256:[0-9a-f]{64}$ ]]');
  for (const job of [buildJob, deployJob]) {
    const variable = 'JOB_DOCKER_CONFIG';
    expect(job.env[variable]).toBe('');
    const isolate = job.steps.find((step: { name?: string }) => step.name === 'Isolate Docker credentials');
    expect(isolate.run).toContain('test -n "$TMP_DOCKER_CFG" && test -d "$TMP_DOCKER_CFG"');
    expect(isolate.run).toContain('echo "JOB_DOCKER_CONFIG=$TMP_DOCKER_CFG" >> "$GITHUB_ENV"');
    const cleanup = job.steps.filter((step: { if?: string }) => step.if === 'always()');
    expect(cleanup).toHaveLength(1);
    expect(cleanup[0].run).toContain(`if [ -n "\${${variable}:-}" ]; then`);
    expect(cleanup[0].run).toContain(`case "$${variable}" in`);
    expect(cleanup[0].run).toContain(`"\${RUNNER_TEMP}/"*) rm -rf -- "$${variable}" ;;`);
    expect(cleanup[0].run.match(/rm -rf/g)).toHaveLength(1);
  }
  expect(text('env.example')).not.toMatch(/^\s*RELEASE_SHA\s*=/m);
  expect(text('docker/env.prod.example')).not.toMatch(/^\s*RELEASE_SHA\s*=/m);
  expect(source).toMatch(/-n "\$PREV_IMAGE"/);
  expect(source).toContain('/api/health/ready');
  expect(source).toContain(`[ "\${RESPONSE##*$'\\n'}" = 200 ]`);
  expect(source).toContain('cosign verify --key /etc/portfolio/cosign.pub "$NEW_IMAGE"');
  expect(source.indexOf('cosign verify --key /etc/portfolio/cosign.pub "$NEW_IMAGE"')).toBeLessThan(source.indexOf('compose pull'));
  expect(source).toContain('release');
  expect(source).toContain('GITHUB_SHA');
  expect(source).toContain('b.status==="ready" && b.release===process.env.EXPECTED_SHA');
  expect(source).not.toMatch(/SSH|DOCKER2_/i);
  expect(source).not.toContain('%q');
  expect(source).toContain('test -n "$TMP_DOCKER_CFG" && test -d "$TMP_DOCKER_CFG"');
  expect(source).toContain('PORTFOLIO_IMAGE="$NEW_IMAGE" docker compose -f compose.yaml.next config --quiet');
  expect(source.indexOf('config --quiet')).toBeLessThan(source.indexOf('mv compose.yaml.next compose.yaml'));
  expect(source).toContain('docker ps -a --filter');
  expect(source).toContain('PREV_IMAGE="$(docker inspect');
  expect(source).not.toContain('2>/dev/null || true');
  expect(source.indexOf('PREV_IMAGE="$(docker inspect')).toBeLessThan(source.indexOf('mv compose.yaml.next compose.yaml'));
  expect(source).toContain('mv compose.yaml.bak compose.yaml');
  const rollback = source.slice(source.indexOf('mv compose.yaml.bak compose.yaml'));
  expect(rollback).toContain('compose up -d; then');
  expect(rollback).not.toContain('running-sync');
  expect(source).toContain("name=^portfolio$");
  expect(source).toContain('export PORTFOLIO_IMAGE="$PREV_IMAGE"');
  expect(source.slice(source.indexOf('mv compose.yaml.bak compose.yaml'))).toContain('curl --silent --output /dev/null');
  expect(source).toContain('[ "$recovered" = true ]');
});

test.each(['build-and-push', 'deploy-docker2'])('failed credential isolation never reaches docker login in %s', (jobName) => {
  const workflow = yaml('.github/workflows/deploy-production.yml');
  const steps = workflow.jobs[jobName].steps;
  const isolate = steps.find((step: { name?: string }) => step.name === 'Isolate Docker credentials').run;
  const dir = mkdtempSync(join(tmpdir(), 'ci-contract-'));
  try {
    writeFileSync(join(dir, 'mktemp'), `#!/bin/sh\ntouch "${join(dir, 'mktemp-called')}"\nexit 42\n`);
    chmodSync(join(dir, 'mktemp'), 0o755);
    const result = spawnSync('bash', ['-e', '-c', isolate], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, RUNNER_TEMP: dir, GITHUB_ENV: join(dir, 'env'),
        GITHUB_SHA: 'test', REGISTRY: 'registry', HARBOR_USERNAME: 'user', HARBOR_PASSWORD: 'password',
        IMAGE_DIGEST: `sha256:${'a'.repeat(64)}` },
    });
    expect(result.error).toBeUndefined();
    expect(result.signal).toBeNull();
    expect(result.status).toBe(42);
    expect(existsSync(join(dir, 'mktemp-called'))).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test.each(['build-and-push', 'deploy-docker2'])('downstream deployment work uses the default success gate in %s', (jobName) => {
  const steps = yaml('.github/workflows/deploy-production.yml').jobs[jobName].steps;
  const isolationIndex = steps.findIndex((step: { name?: string }) => step.name === 'Isolate Docker credentials');
  const operationIndex = steps.findIndex((step: { name?: string }) =>
    step.name === (jobName === 'build-and-push' ? 'Build and push' : 'Deploy immutable image'));
  expect(isolationIndex).toBeGreaterThanOrEqual(0);
  expect(operationIndex).toBeGreaterThan(isolationIndex);
  expect(steps[operationIndex].if).toBeUndefined();
});

test('standalone image and compose stacks keep runtime secrets outside the image', () => {
  expect(text('app/.dockerignore').split(/\r?\n/)).toContain('**/running-archive.json');
  const dockerfile = text('docker/dockerfiles/Dockerfile.prod');
  expect(dockerfile).not.toMatch(/^(?:ARG|ENV)\s+\w*(?:TOKEN|PASSWORD|SECRET|KEY)/im);
  expect(dockerfile).toContain('USER 1001:1001');
  expect(dockerfile).toContain('COPY --from=builder --chown=nextjs:nextjs /app/sync ./sync');
  const siteCompose = yaml('docker/docker-compose.prod.yml');
  const workerCompose = yaml('docker/docker-compose.sync.prod.yml');
  const prod = siteCompose.services.portfolio;
  const sync = workerCompose.services['running-sync'];
  const local = yaml('docker-compose.yml').services.portfolio;
  expect(Object.keys(siteCompose.services)).toEqual(['portfolio']);
  expect(text('docker/docker-compose.prod.yml')).not.toContain('.env.sync');
  expect(workerCompose.name).toBe('portfolio-running-sync');
  expect(Object.keys(workerCompose.services)).toEqual(['running-sync']);
  expect(prod.env_file).toEqual([{ path: '.env', required: false }]);
  expect(prod.volumes).toContain('./data:/app/data:ro');
  expect(prod.environment.RUNNING_ARCHIVE_PATH).toBe('/app/data/running/running-archive.json');
  expect(sync.image).toBe(prod.image);
  expect(sync.env_file).toEqual([{ path: '.env.sync', required: false }]);
  expect(sync.volumes).toEqual(['./data/running:/data/running']);
  expect(sync.environment.RUNNING_ARCHIVE_PATH).toBe('/data/running/running-archive.json');
  const restoreInstructions = text('README.md').split('## Production cutover checklist')[1];
  expect(restoreInstructions).toContain(`\`${sync.environment.RUNNING_ARCHIVE_PATH.slice(1)}\``);
  expect(sync.ports).toBeUndefined();
  expect(sync.depends_on).toBeUndefined();
  expect(sync.read_only).toBe(true);
  expect(sync.cap_drop).toEqual(['ALL']);
  expect(sync.security_opt).toEqual(['no-new-privileges:true']);
  expect(local.build.context).toBe('./app');
  expect(local.build.dockerfile).toBe('../docker/dockerfiles/Dockerfile.dev');
  expect(local.environment.NODE_ENV).toBe('development');
  expect(local.environment.RUNNING_ARCHIVE_PATH).toBe('/app/__tests__/fixtures/running-archive.sample.json');
  expect(local.volumes).toEqual(expect.arrayContaining(['./app:/app', '/app/node_modules', '/app/.next']));
});

test('worker failure after readiness is non-fatal and does not leak diagnostics', () => {
  const steps = yaml('.github/workflows/deploy-production.yml').jobs['deploy-docker2'].steps;
  const script = steps.find((step: { name?: string }) => step.name === 'Deploy immutable image').run;
  const dir = mkdtempSync(join(tmpdir(), 'ci-worker-'));
  try {
    writeFileSync(join(dir, 'docker'), `#!/bin/sh
case "$*" in
  *compose.sync.yaml*) touch "${join(dir, 'worker-called')}"; echo invented-secret-diagnostic >&2; exit 1 ;;
  *"compose port"*) echo 127.0.0.1:3080 ;;
esac
exit 0
`);
    writeFileSync(join(dir, 'curl'), '#!/bin/sh\nprintf \'{"status":"ready","release":"test"}\\n200\'\n');
    writeFileSync(join(dir, 'cosign'), '#!/bin/sh\nexit 0\n');
    for (const command of ['docker', 'curl', 'cosign']) chmodSync(join(dir, command), 0o755);
    const result = spawnSync('bash', ['-c', script.replaceAll('/opt/stacks/portfolio', dir)], {
      cwd: repoRoot,
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GITHUB_WORKSPACE: repoRoot,
        GITHUB_SHA: 'test', REGISTRY: 'registry', HARBOR_USERNAME: 'user', HARBOR_PASSWORD: 'password',
        IMAGE_DIGEST: `sha256:${'a'.repeat(64)}` },
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(existsSync(join(dir, 'worker-called'))).toBe(true);
    expect(result.stdout + result.stderr).not.toContain('invented-secret-diagnostic');
    expect(result.stdout + result.stderr).toContain('::warning::');
    expect(script.indexOf('docker-compose.sync.prod.yml')).toBeGreaterThan(script.indexOf('b.status==="ready"'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test.each([
  { scenario: 'candidate-fails', previous: true },
  { scenario: 'candidate-fails', previous: false },
  { scenario: 'rollback-fails', previous: true },
  { scenario: 'wrong-sha', previous: true },
])('failed deployment: $scenario with previous=$previous', ({ scenario, previous }) => {
  const script = yaml('.github/workflows/deploy-production.yml').jobs['deploy-docker2'].steps
    .find((step: { name?: string }) => step.name === 'Deploy immutable image').run as string;
  const dir = mkdtempSync(join(tmpdir(), 'ci-rollback-'));
  const log = join(dir, 'calls');
  const newImage = `registry/private-library/portfolio@sha256:${'a'.repeat(64)}`;
  try {
    writeFileSync(join(dir, 'compose.yaml'), 'previous compose');
    writeFileSync(join(dir, 'docker'), `#!/bin/sh
echo "$PORTFOLIO_IMAGE|$*" >> "$CALLS"
case "$*" in
  "ps -a "*) [ "$PREVIOUS" = true ] && echo previous-container; exit 0 ;;
  "inspect "*) echo previous-image; exit 0 ;;
  *"compose -f compose.yaml port"*) echo 127.0.0.1:4567; exit 0 ;;
  *"compose -f compose.yaml up -d"*)
    if [ "$PORTFOLIO_IMAGE" = previous-image ]; then cat compose.yaml > "$PREVIOUS_COMPOSE"; else cat compose.yaml > "$CANDIDATE_COMPOSE"; fi
    if [ "$PORTFOLIO_IMAGE" != previous-image ] && [ "$SCENARIO" != wrong-sha ]; then exit 1; fi
    if [ "$PORTFOLIO_IMAGE" = previous-image ] && [ "$SCENARIO" = rollback-fails ]; then exit 1; fi ;;
  "exec "*) export "$4"; shift 5; exec "$@" ;;
esac
exit 0
`);
    writeFileSync(join(dir, 'curl'), `#!/bin/sh
echo "curl|$*" >> "$CALLS"
if [ "$PORTFOLIO_IMAGE" = previous-image ]; then
  body='{"status":"ready","release":"previous-wrong-sha"}'
  echo "previous-response|$body" >> "$CALLS"
else
  body='{"status":"ready","release":"other"}'
fi
case "$*" in *"--output /dev/null"*) printf 200 ;; *) printf '%s\\n200' "$body" ;; esac
`);
    writeFileSync(join(dir, 'cosign'), '#!/bin/sh\nexit 0\n');
    writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n');
    for (const command of ['docker', 'curl', 'cosign', 'sleep']) chmodSync(join(dir, command), 0o755);
    const result = spawnSync('bash', ['-c', script.replaceAll('/opt/stacks/portfolio', dir)], {
      cwd: repoRoot,
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, CALLS: log, SCENARIO: scenario,
        CANDIDATE_COMPOSE: join(dir, 'candidate-compose'), PREVIOUS_COMPOSE: join(dir, 'previous-compose'),
        PREVIOUS: String(previous), GITHUB_WORKSPACE: repoRoot, GITHUB_SHA: 'test', REGISTRY: 'registry',
        HARBOR_USERNAME: 'user', HARBOR_PASSWORD: 'password', IMAGE_DIGEST: `sha256:${'a'.repeat(64)}` },
      encoding: 'utf8',
    });
    const calls = readFileSync(log, 'utf8');
    expect(result.status).toBe(1);
    expect(calls).toContain(`${newImage}|compose -f compose.yaml.next config --quiet`);
    expect(calls).toContain(`${newImage}|compose -f compose.yaml up -d`);
    expect(readFileSync(join(dir, 'candidate-compose'), 'utf8')).toBe(text('docker/docker-compose.prod.yml'));
    expect(calls.includes('previous-image|compose -f compose.yaml up -d')).toBe(previous);
    if (previous) expect(readFileSync(join(dir, 'previous-compose'), 'utf8')).toBe('previous compose');
    expect(calls).not.toContain('compose.sync.yaml');
    if (scenario === 'rollback-fails') expect(result.stderr).toContain('Rollback failed');
    if (scenario === 'wrong-sha') {
      expect(calls).toContain('http://127.0.0.1:4567/api/health/ready');
      expect(calls).toContain('exec -i -e EXPECTED_SHA=test');
      expect(calls).toContain('curl|--silent --output /dev/null --max-time 1 --write-out %{http_code} http://127.0.0.1:4567/api/health/ready');
      expect(calls).toContain('previous-response|{"status":"ready","release":"previous-wrong-sha"}');
      expect(calls).not.toContain('previous-image|exec ');
      expect(result.stdout).not.toContain('verified');
    }
    if (previous) expect(readFileSync(join(dir, 'compose.yaml'), 'utf8')).toBe('previous compose');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
