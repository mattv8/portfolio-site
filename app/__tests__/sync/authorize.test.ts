/** @jest-environment node */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

it('prints usage and exits nonzero without arguments', () => {
  const result = spawnSync(process.execPath, [resolve(process.cwd(), 'sync/authorize.ts')], { encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain('Usage:');
});

it('writes credentials atomically with private permissions and builds a PKCE URL', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'health-auth-'));
  try {
    const output = resolve(dir, 'credentials');
    writeFileSync(output, 'old', { mode: 0o644 });
    const moduleUrl = pathToFileURL(resolve(process.cwd(), 'sync/authorize.ts')).href;
    const script = `import { writeCredentials, authorizationUrl } from ${JSON.stringify(moduleUrl)};
      await writeCredentials(process.argv[1], { clientId: 'client', clientSecret: 'secret', refreshToken: 'refresh' });
      const url = new URL(authorizationUrl({ clientId: 'client', redirectUri: 'http://127.0.0.1:1234', state: 'state', verifier: 'verifier' }));
      const scopes = ['https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly', 'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly'];
      if (url.searchParams.get('code_challenge_method') !== 'S256' || url.searchParams.get('scope') !== scopes.join(' ')) process.exit(2);`;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script, output], { encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(statSync(output).mode & 0o777).toBe(0o600);
    expect(readFileSync(output, 'utf8')).toContain("GOOGLE_HEALTH_REFRESH_TOKEN='refresh'");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it.each(['success', 'denied', 'missing-scope', 'missing-refresh', 'unlinked', 'bad-token', 'bad-identity', 'bad-token-type'])(
  'handles the %s OAuth flow using a loopback listener',
  (scenario) => {
    const dir = mkdtempSync(resolve(tmpdir(), 'health-auth-flow-'));
    try {
      const clientPath = resolve(dir, 'client.json');
      const output = resolve(dir, 'output');
      writeFileSync(clientPath, JSON.stringify({ installed: { client_id: 'fake-client-id', client_secret: 'fake-client-secret' } }));
      writeFileSync(output, 'old', { mode: 0o644 });
      const moduleUrl = pathToFileURL(resolve(process.cwd(), 'sync/authorize.ts')).href;
      const script = `
        import { authorize } from ${JSON.stringify(moduleUrl)};
        import { connect } from 'node:net';
        const SCOPES = ['https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly', 'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly'];
        const [client, output, scenario] = process.argv.slice(1);
        const logs = [];
        let onUrl;
        const urlReady = new Promise(resolve => { onUrl = resolve; });
        console.log = message => { logs.push(message); onUrl(new URL(message.split('\\n')[1])); };
        const fakeFetch = async (url) => {
          if (url.includes('/token') && scenario === 'bad-token') return new Response('{private-token', { status: 200 });
          if (url.includes('/token')) return Response.json({
            access_token: scenario === 'bad-token-type' ? {} : 'fake-access-token',
            refresh_token: scenario === 'missing-refresh' ? undefined : 'fake-refresh-token',
            scope: scenario === 'missing-scope' ? SCOPES[0] : SCOPES.join(' '),
          });
          if (scenario === 'bad-identity') return new Response('{private-identity', { status: 200 });
          return scenario === 'unlinked'
            ? Response.json({ error: { details: [{ reason: 'ACCOUNT_NOT_LINKED' }] } }, { status: 403 })
            : Response.json({});
        };
        const result = authorize(client, output, fakeFetch).then(() => '', error => error.message);
        const url = await urlReady;
        const redirect = url.searchParams.get('redirect_uri');
        const state = url.searchParams.get('state');
        const malformed = await new Promise((resolve, reject) => {
          const socket = connect(Number(new URL(redirect).port), '127.0.0.1', () => socket.write('GET http://[ HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n'));
          let response = '';
          socket.on('data', chunk => { response += chunk; });
          socket.on('end', () => resolve(response));
          socket.on('error', reject);
        });
        const favicon = await fetch(redirect + '/favicon.ico');
        const mismatch = await fetch(redirect + '/?code=bad&state=bad');
        const query = new URLSearchParams({ state, [scenario === 'denied' ? 'error' : 'code']: 'test' });
        const callback = await fetch(redirect + '/?' + query);
        const callbackText = await callback.text();
        const error = await result;
        process.stdout.write(JSON.stringify({ malformed, favicon: favicon.status, mismatch: mismatch.status, callback: callback.status, callbackText, error, logs }));
      `;
      const child = spawnSync(process.execPath, ['--input-type=module', '-e', script, clientPath, output, scenario], {
        encoding: 'utf8', timeout: 10000,
      });
      expect(child.status).toBe(0);
      const result = JSON.parse(child.stdout);
      expect(result.malformed).toContain('400');
      expect(result.favicon).toBe(404);
      expect(result.mismatch).toBe(400);
      expect(result.callback).toBe(scenario === 'denied' ? 400 : 200);
      if (scenario === 'missing-scope' || scenario === 'unlinked') {
        expect(result.callbackText).toMatch(/authorization complete/i);
        expect(result.error).not.toBe('');
      }
      expect(JSON.stringify(result.logs)).not.toContain('fake-client-secret');
      expect(JSON.stringify(result.logs)).not.toContain('fake-refresh-token');
      expect(JSON.stringify(result.logs)).not.toContain('fake-access-token');
      if (scenario === 'success') {
        expect(result.error).toBe('');
        expect(statSync(output).mode & 0o777).toBe(0o600);
        expect(readFileSync(output, 'utf8')).toBe(
          "GOOGLE_HEALTH_CLIENT_ID='fake-client-id'\nGOOGLE_HEALTH_CLIENT_SECRET='fake-client-secret'\nGOOGLE_HEALTH_REFRESH_TOKEN='fake-refresh-token'\n",
        );
      } else {
        const message = scenario === 'denied' ? 'denied' : scenario === 'unlinked' ? 'Link the account'
          : scenario === 'bad-token' ? 'Invalid token response' : scenario === 'bad-identity' ? 'Invalid identity response' : 'both scopes';
        expect(result.error).toContain(message);
        expect(result.error).not.toContain('private-');
        expect(readFileSync(output, 'utf8')).toBe('old');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

it('rejects malformed client JSON without printing its contents or changing output', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'health-auth-invalid-'));
  try {
    const client = resolve(dir, 'client');
    const output = resolve(dir, 'output');
    writeFileSync(client, '{"private-secret":');
    writeFileSync(output, 'unchanged');
    const child = spawnSync(process.execPath, [resolve(process.cwd(), 'sync/authorize.ts'), client, output], { encoding: 'utf8' });
    expect(child.status).toBe(1);
    expect(child.stderr).toContain('Invalid desktop OAuth client JSON');
    expect(child.stderr + child.stdout).not.toContain('private-secret');
    expect(readFileSync(output, 'utf8')).toBe('unchanged');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('writes Compose-compatible literal dollar and hash values and rejects unsafe values', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'health-auth-env-'));
  try {
    const output = resolve(dir, 'output');
    const moduleUrl = pathToFileURL(resolve(process.cwd(), 'sync/authorize.ts')).href;
    const script = `import { writeCredentials } from ${JSON.stringify(moduleUrl)};
      await writeCredentials(process.argv[1], { clientId: 'id', clientSecret: 'a$#b', refreshToken: 'token' });
      try { await writeCredentials(process.argv[1], { clientId: 'id', clientSecret: "bad'quote", refreshToken: 'token' }); process.exit(2); }
      catch (e) { if (e.message !== 'Invalid credential value') process.exit(3); }`;
    expect(spawnSync(process.execPath, ['--input-type=module', '-e', script, output]).status).toBe(0);
    const child = spawnSync(process.execPath, ['--env-file', output, '-e', 'process.stdout.write(process.env.GOOGLE_HEALTH_CLIENT_SECRET)'], { encoding: 'utf8' });
    expect(child.status).toBe(0);
    expect(child.stdout).toBe('a$#b');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
