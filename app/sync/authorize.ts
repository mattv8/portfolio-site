import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const SCOPES = ['activity_and_fitness', 'health_metrics_and_measurements']
  .map((name) => `https://www.googleapis.com/auth/googlehealth.${name}.readonly`);

interface AuthorizationDetails {
  clientId: string;
  redirectUri: string;
  state: string;
  verifier: string;
}

interface OAuthClient { clientId: string; clientSecret: string }

export function authorizationUrl({ clientId, redirectUri, state, verifier }: AuthorizationDetails): string {
  const query = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPES.join(' '), state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    access_type: 'offline', prompt: 'consent',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${query}`;
}

export async function writeCredentials(path: string, credentials: { clientId: string; clientSecret: string; refreshToken: string }): Promise<void> {
  const quote = (value: string) => {
    if (typeof value !== 'string' || !/^[\x21-\x26\x28-\x5b\x5d-\x7e]+$/.test(value)) {
      throw new Error('Invalid credential value');
    }
    return `'${value}'`;
  };
  const contents = `GOOGLE_HEALTH_CLIENT_ID=${quote(credentials.clientId)}\nGOOGLE_HEALTH_CLIENT_SECRET=${quote(credentials.clientSecret)}\nGOOGLE_HEALTH_REFRESH_TOKEN=${quote(credentials.refreshToken)}\n`;
  const temporary = `${path}.${randomBytes(12).toString('hex')}.tmp`;
  try {
    await writeFile(temporary, contents, { mode: 0o600, flag: 'wx' });
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

async function loadClient(clientPath: string): Promise<OAuthClient> {
  const contents = await readFile(clientPath, 'utf8');
  let json: { installed?: { client_id?: unknown; client_secret?: unknown } } | null;
  try {
    json = JSON.parse(contents);
  } catch {
    throw new Error('Invalid desktop OAuth client JSON');
  }
  const clientId = json?.installed?.client_id;
  const clientSecret = json?.installed?.client_secret;
  if (typeof clientId !== 'string' || !clientId.trim() || typeof clientSecret !== 'string' || !clientSecret.trim()) {
    throw new Error('Invalid desktop OAuth client JSON');
  }
  return { clientId, clientSecret };
}

async function waitForCallback(clientId: string): Promise<{ code: string; verifier: string; redirectUri: string }> {
  const verifier = randomBytes(48).toString('base64url');
  const state = randomBytes(24).toString('base64url');
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Unable to start authorization listener');
  }
  const redirectUri = `http://127.0.0.1:${address.port}`;
  let code: string;
  try {
    code = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Authorization timed out')), 600_000);
      server.on('request', (req, res) => {
        let url: URL;
        try {
          if (req.method !== 'GET' || !req.url?.startsWith('/') || req.url.startsWith('//')) {
            res.writeHead(400).end(); return;
          }
          url = new URL(req.url, redirectUri);
        } catch {
          res.writeHead(400).end(); return;
        }
        if (url.pathname !== '/') { res.writeHead(404).end(); return; }
        const params = url.searchParams;
        if (!params.has('code') && !params.has('error')) { res.writeHead(404).end(); return; }
        if (params.get('state') !== state) { res.writeHead(400).end('Unexpected request'); return; }
        clearTimeout(timeout);
        if (params.has('error') || !params.get('code')) {
          res.writeHead(400).end('Authorization failed');
          reject(new Error('Authorization was denied'));
          return;
        }
        const code = params.get('code')!;
        res.on('finish', () => resolve(code));
        res.writeHead(200).end('Authorization complete. You may close this page.');
      });
      console.log(`Open this URL to authorize:\n${authorizationUrl({ clientId, redirectUri, state, verifier })}`);
    });
  } finally {
    server.close();
    server.closeAllConnections();
  }
  return { code, verifier, redirectUri };
}

async function exchangeCode(
  client: OAuthClient,
  callback: { code: string; verifier: string; redirectUri: string },
  requestFetch: typeof fetch,
): Promise<{ accessToken: string; refreshToken: string }> {
  const response = await requestFetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: client.clientId, client_secret: client.clientSecret, code: callback.code,
      code_verifier: callback.verifier, grant_type: 'authorization_code', redirect_uri: callback.redirectUri,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`token HTTP ${response.status}`);
  const token = await response.json().catch(() => { throw new Error('Invalid token response'); }) as {
    access_token?: unknown; refresh_token?: unknown; scope?: unknown;
  } | null;
  if (typeof token?.access_token !== 'string' || !token.access_token.trim() ||
      typeof token.refresh_token !== 'string' || !token.refresh_token.trim() || typeof token.scope !== 'string' ||
      !SCOPES.every((scope) => (token.scope as string).split(' ').includes(scope))) {
    throw new Error('Authorization did not return both scopes and a refresh token');
  }
  return { accessToken: token.access_token, refreshToken: token.refresh_token };
}

async function verifyIdentity(accessToken: string, requestFetch: typeof fetch): Promise<void> {
  const identity = await requestFetch('https://health.googleapis.com/v4/users/me/identity', {
    headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(30_000),
  });
  const body = await identity.json().catch(() => { throw new Error('Invalid identity response'); }) as {
    error?: { details?: { reason?: string }[] };
  } | null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid identity response');
  if (!identity.ok) {
    if (Array.isArray(body.error?.details) && body.error.details.some((detail) => detail?.reason === 'ACCOUNT_NOT_LINKED')) {
      throw new Error('Link the account in the Google Health app before authorizing');
    }
    throw new Error(`identity HTTP ${identity.status}`);
  }
}

export async function authorize(clientPath: string, outputPath: string, requestFetch: typeof fetch = fetch): Promise<void> {
  const client = await loadClient(clientPath);
  const callback = await waitForCallback(client.clientId);
  const token = await exchangeCode(client, callback, requestFetch);
  await verifyIdentity(token.accessToken, requestFetch);
  await writeCredentials(outputPath, { ...client, refreshToken: token.refreshToken });
}

async function main(): Promise<void> {
  if (process.argv.length !== 4) {
    console.error('Usage: node app/sync/authorize.ts <client-json-path> <output-env-path>');
    process.exitCode = 1;
    return;
  }
  try {
    await authorize(process.argv[2], process.argv[3]);
    console.log('Authorization complete; credentials written.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Authorization failed');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
