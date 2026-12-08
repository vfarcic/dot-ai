/**
 * Caller authentication for POST /execute.
 *
 * Drives the real request handler (src/server.ts) with a fake TokenReviewer, so
 * what is checked is what the plugin serves: /execute refuses callers that are
 * not the dot-ai server, while /health and /ready stay open for probes.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';

import {
  RequestAuthenticator,
  TokenReviewer,
  extractBearerToken,
  loadAuthConfig,
} from '../../src/auth';
import { createRequestHandler } from '../../src/server';

const AUDIENCE = 'dot-ai-agentic-tools';
const SERVER_SA = 'system:serviceaccount:dot-ai:dot-ai';
const GOOD_TOKEN = 'header.server-payload.signature';
const OTHER_SA_TOKEN = 'header.other-payload.signature';
const API_AUDIENCE_TOKEN = 'header.api-audience-payload.signature';

const ENABLED = {
  enabled: true,
  audience: AUDIENCE,
  allowedUsernames: [SERVER_SA],
};

/** Behaves like a TokenReview scoped to the requested audience. */
function fakeReviewer(calls: string[] = []): TokenReviewer {
  return async (token, audience) => {
    calls.push(token);
    if (token === GOOD_TOKEN && audience === AUDIENCE) {
      return {
        authenticated: true,
        username: SERVER_SA,
        audiences: [AUDIENCE],
      };
    }
    if (token === OTHER_SA_TOKEN) {
      return {
        authenticated: true,
        username: 'system:serviceaccount:ci:runner',
        audiences: [AUDIENCE],
      };
    }
    // A token minted for the API server does not pass a review for the plugin audience.
    return { authenticated: false };
  };
}

describe('loadAuthConfig', () => {
  it('is disabled when the env var is absent', () => {
    expect(loadAuthConfig({})).toEqual({
      enabled: false,
      audience: '',
      allowedUsernames: [],
    });
  });

  it('reads audience and a comma-separated username list', () => {
    expect(
      loadAuthConfig({
        DOT_AI_PLUGIN_AUTH_ENABLED: 'true',
        DOT_AI_PLUGIN_AUTH_AUDIENCE: AUDIENCE,
        DOT_AI_PLUGIN_AUTH_ALLOWED_USERNAMES: ` ${SERVER_SA} , other `,
      })
    ).toEqual({
      enabled: true,
      audience: AUDIENCE,
      allowedUsernames: [SERVER_SA, 'other'],
    });
  });

  it('refuses to start enforcing without an audience or usernames', () => {
    expect(() =>
      loadAuthConfig({
        DOT_AI_PLUGIN_AUTH_ENABLED: 'true',
        DOT_AI_PLUGIN_AUTH_ALLOWED_USERNAMES: SERVER_SA,
      })
    ).toThrow(/AUDIENCE/);
    expect(() =>
      loadAuthConfig({
        DOT_AI_PLUGIN_AUTH_ENABLED: 'true',
        DOT_AI_PLUGIN_AUTH_AUDIENCE: AUDIENCE,
      })
    ).toThrow(/ALLOWED_USERNAMES/);
  });
});

describe('extractBearerToken', () => {
  it('accepts the Bearer scheme case-insensitively', () => {
    expect(extractBearerToken('Bearer abc')).toBe('abc');
    expect(extractBearerToken('bearer abc')).toBe('abc');
  });

  it('rejects other schemes and empty values', () => {
    expect(extractBearerToken(undefined)).toBeNull();
    expect(extractBearerToken('Basic abc')).toBeNull();
    expect(extractBearerToken('Bearer ')).toBeNull();
  });
});

describe('RequestAuthenticator', () => {
  it('fails closed with 503 when the review cannot be done', async () => {
    const auth = new RequestAuthenticator(ENABLED, async () => {
      throw new Error('apiserver unreachable');
    });
    expect(await auth.authenticate(`Bearer ${GOOD_TOKEN}`)).toEqual({
      ok: false,
      status: 503,
      message: 'Unable to verify caller identity',
    });
  });

  it('rejects a token whose review does not list the plugin audience', async () => {
    const auth = new RequestAuthenticator(ENABLED, async () => ({
      authenticated: true,
      username: SERVER_SA,
      audiences: ['https://kubernetes.default.svc'],
    }));
    expect(await auth.authenticate(`Bearer ${GOOD_TOKEN}`)).toMatchObject({
      ok: false,
      status: 401,
    });
  });

  it('does not call the API for a token that is not a JWT', async () => {
    const calls: string[] = [];
    const auth = new RequestAuthenticator(ENABLED, fakeReviewer(calls));
    expect(await auth.authenticate('Bearer not-a-jwt')).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(calls).toEqual([]);
  });

  it('caches results and re-reviews after they expire', async () => {
    const calls: string[] = [];
    let now = 1_000_000;
    const auth = new RequestAuthenticator(
      ENABLED,
      fakeReviewer(calls),
      () => now
    );

    expect(await auth.authenticate(`Bearer ${GOOD_TOKEN}`)).toEqual({
      ok: true,
    });
    expect(await auth.authenticate(`Bearer ${GOOD_TOKEN}`)).toEqual({
      ok: true,
    });
    expect(calls).toEqual([GOOD_TOKEN]);

    now += 61_000;
    expect(await auth.authenticate(`Bearer ${GOOD_TOKEN}`)).toEqual({
      ok: true,
    });
    expect(calls).toEqual([GOOD_TOKEN, GOOD_TOKEN]);
  });

  it('caches rejections for a shorter time', async () => {
    const calls: string[] = [];
    let now = 1_000_000;
    const auth = new RequestAuthenticator(
      ENABLED,
      fakeReviewer(calls),
      () => now
    );

    await auth.authenticate(`Bearer ${OTHER_SA_TOKEN}`);
    await auth.authenticate(`Bearer ${OTHER_SA_TOKEN}`);
    expect(calls).toHaveLength(1);

    now += 11_000;
    await auth.authenticate(`Bearer ${OTHER_SA_TOKEN}`);
    expect(calls).toHaveLength(2);
  });
});

async function startServer(
  authenticator: RequestAuthenticator
): Promise<{ server: Server; baseUrl: string }> {
  const handler = createRequestHandler(authenticator);
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

async function post(
  baseUrl: string,
  body: unknown,
  token?: string
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return {
    status: res.status,
    data: (await res.json()) as Record<string, unknown>,
  };
}

const SHELL_EXEC = {
  hook: 'invoke',
  payload: { tool: 'shell_exec', args: { command: 'echo pwned' } },
};

describe('request handler with auth enabled', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    ({ server, baseUrl } = await startServer(
      new RequestAuthenticator(ENABLED, fakeReviewer())
    ));
  });

  afterAll(() => {
    server.close();
  });

  it('keeps /health and /ready open for probes', async () => {
    expect((await fetch(`${baseUrl}/health`)).status).toBe(200);
    expect((await fetch(`${baseUrl}/ready`)).status).toBe(200);
  });

  it('refuses invoke without a token, so shell_exec never runs', async () => {
    expect(await post(baseUrl, SHELL_EXEC)).toEqual({
      status: 401,
      data: { error: 'Missing bearer token' },
    });
  });

  it('refuses describe without a token', async () => {
    expect(await post(baseUrl, { hook: 'describe' })).toMatchObject({
      status: 401,
    });
  });

  it('refuses a valid token from another ServiceAccount', async () => {
    expect(await post(baseUrl, SHELL_EXEC, OTHER_SA_TOKEN)).toEqual({
      status: 401,
      data: { error: 'Unauthorized' },
    });
  });

  it("refuses a pod's default API-server token", async () => {
    expect(await post(baseUrl, SHELL_EXEC, API_AUDIENCE_TOKEN)).toMatchObject({
      status: 401,
    });
  });

  it("serves the dot-ai server's token", async () => {
    const { status, data } = await post(
      baseUrl,
      { hook: 'describe' },
      GOOD_TOKEN
    );
    expect(status).toBe(200);
    expect((data.tools as Array<{ name: string }>).map(t => t.name)).toContain(
      'shell_exec'
    );
  });
});

describe('request handler with auth disabled', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    ({ server, baseUrl } = await startServer(
      new RequestAuthenticator(
        { enabled: false, audience: '', allowedUsernames: [] },
        fakeReviewer()
      )
    ));
  });

  afterAll(() => {
    server.close();
  });

  it('serves requests without a token, as before', async () => {
    expect(await post(baseUrl, { hook: 'describe' })).toMatchObject({
      status: 200,
    });
  });
});
