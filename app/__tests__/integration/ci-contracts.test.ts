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

test('deployment is master-only and has isolated cleanup and rollback', () => {
  const source = text('.github/workflows/deploy-production.yml');
  const workflow = yaml('.github/workflows/deploy-production.yml');
  expect(workflow.on.pull_request).toBeUndefined();
  expect(workflow.on.pull_request_target).toBeUndefined();
  expect(workflow.on.push.branches).toEqual(['master']);
  expect(Object.keys(workflow.on).sort()).toEqual(['push', 'workflow_dispatch']);
  for (const job of Object.values(workflow.jobs) as Array<{
    'runs-on': string[];
    if: string;
    environment: string;
    steps: Array<{ if?: string }>;
  }>) {
    expect(job['runs-on']).toEqual(['self-hosted', 'Linux', 'X64', 'buildserver']);
    expect(job.if).toContain("github.ref == 'refs/heads/master'");
    expect(job.environment).toBe('production');
    expect(job.steps.some((step) => step.if === 'always()')).toBe(true);
  }
  const buildJob = workflow.jobs['build-and-push'];
  const deployJob = workflow.jobs['deploy-docker2'];
  const build = buildJob.steps.find((step: { id?: string }) => step.id === 'image').run;
  expect(build).toContain('docker/dockerfiles/Dockerfile.prod');
  expect(build).toMatch(/(?:^|\s)\.\/app(?:\s|$)/);
  expect(source).toContain('docker/docker-compose.prod.yml');
  expect(build).toContain('DIGEST="${PUSHED_REF#*@}"');
  expect(build).toContain('[[ "$DIGEST" =~ ^sha256:[0-9a-f]{64}$ ]]');
  expect(build.match(/echo "image_digest=.*" >> "\$GITHUB_OUTPUT"/g)).toEqual(['echo "image_digest=$DIGEST" >> "$GITHUB_OUTPUT"']);
  expect(deployJob.steps.find((step: { name?: string }) => step.name === 'Deploy immutable image').env).toMatchObject({
    REGISTRY: '${{ secrets.HARBOR_REGISTRY }}', IMAGE_DIGEST: '${{ needs.build-and-push.outputs.image_digest }}',
  });
  expect(source).toContain('NEW_IMAGE="${REGISTRY}/private-library/portfolio@${IMAGE_DIGEST}"');
  expect(source).toContain('[[ "$IMAGE_DIGEST" =~ ^sha256:[0-9a-f]{64}$ ]]');
  for (const [job, variable] of [[buildJob, 'JOB_DOCKER_CONFIG'], [deployJob, 'JOB_SSH_DIR']] as const) {
    expect(job.env[variable]).toBe('');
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
  expect(source).toContain('release');
  expect(source).toContain('GITHUB_SHA');
  expect(source).toContain('b.status==="ready" && b.release===process.env.EXPECTED_SHA');
  expect(source).toContain('StrictHostKeyChecking=yes');
  expect(source).toContain('BatchMode=yes');
  expect(source).not.toContain('%q');
  expect(source).toContain('test -n "$TMP_DOCKER_CFG" && test -d "$TMP_DOCKER_CFG"');
  expect(source).toContain('test -n "$TMP_SSH_DIR" && test -d "$TMP_SSH_DIR"');
  expect(source).toContain('PORTFOLIO_IMAGE="$NEW_IMAGE" docker compose -f compose.yaml.next config --quiet');
  expect(source.indexOf('config --quiet')).toBeLessThan(source.indexOf('mv compose.yaml.next compose.yaml'));
  expect(source).toContain('docker ps -a --filter');
  expect(source).toContain('PREV_IMAGE="$(docker inspect');
  expect(source).not.toContain('2>/dev/null || true');
  expect(source.indexOf('PREV_IMAGE="$(docker inspect')).toBeLessThan(source.indexOf('mv compose.yaml.next compose.yaml'));
  expect(source).toContain('mv compose.yaml.bak compose.yaml');
  expect(source).toContain('export PORTFOLIO_IMAGE="$PREV_IMAGE"');
  expect(source.slice(source.indexOf('mv compose.yaml.bak compose.yaml'))).toContain('curl --silent --output /dev/null');
  expect(source).toContain('[ "$recovered" = true ]');
  expect(source).toContain("IFS= read -r HARBOR_PASSWORD");
  const remoteCommand = source.match(/"\$DEPLOY_USER@\$DEPLOY_HOST" ('[^']+')/)?.[1];
  expect(remoteCommand).toBe("'bash -s'");
  expect(spawnSync('sh', ['-n', '-c', remoteCommand!.slice(1, -1)]).status).toBe(0);
});

test('failed credential isolation never reaches docker login', () => {
  const workflow = yaml('.github/workflows/deploy-production.yml');
  const steps = workflow.jobs['build-and-push'].steps;
  const isolate = steps.find((step: { name?: string }) => step.name === 'Isolate Docker credentials').run;
  const build = steps.find((step: { name?: string }) => step.name === 'Build and push').run;
  const dir = mkdtempSync(join(tmpdir(), 'ci-contract-'));
  try {
    writeFileSync(join(dir, 'mktemp'), '#!/bin/sh\nexit 1\n');
    writeFileSync(join(dir, 'docker'), `#!/bin/sh\ntouch "${join(dir, 'docker-called')}"\n`);
    chmodSync(join(dir, 'mktemp'), 0o755);
    chmodSync(join(dir, 'docker'), 0o755);
    const result = spawnSync('bash', ['-c', `${isolate}\n${build}`], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, RUNNER_TEMP: dir, GITHUB_ENV: join(dir, 'env'),
        GITHUB_SHA: 'test', REGISTRY: 'registry', HARBOR_USERNAME: 'user', HARBOR_PASSWORD: 'password' },
    });
    expect(result.status).not.toBe(0);
    expect(existsSync(join(dir, 'docker-called'))).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('standalone image and compose stacks keep runtime secrets outside the image', () => {
  const dockerfile = text('docker/dockerfiles/Dockerfile.prod');
  expect(dockerfile).not.toMatch(/^(?:ARG|ENV)\s+\w*(?:TOKEN|PASSWORD|SECRET|KEY)/im);
  expect(dockerfile).toContain('USER 1001:1001');
  const prod = yaml('docker/docker-compose.prod.yml').services.portfolio;
  const local = yaml('docker-compose.yml').services.portfolio;
  expect(prod.env_file).toEqual([{ path: '.env', required: false }]);
  expect(prod.volumes).toContain('./data:/app/data:ro');
  expect(local.build.context).toBe('./app');
  expect(local.build.dockerfile).toBe('../docker/dockerfiles/Dockerfile.dev');
  expect(local.environment.NODE_ENV).toBe('development');
  expect(local.environment.RUNNING_ARCHIVE_PATH).toBe('/app/__tests__/fixtures/running-archive.sample.json');
  expect(local.volumes).toEqual(expect.arrayContaining(['./app:/app', '/app/node_modules', '/app/.next']));
});
