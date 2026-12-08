/**
 * Unit Tests: PluginClient bearer token
 *
 * The server authenticates to the agentic-tools plugin with a projected
 * ServiceAccount token whose path comes from plugins.json (authTokenFile).
 * What has to hold: the token is read from the file on every request (the
 * kubelet rotates it), and a plugin without authTokenFile receives no
 * Authorization header, so the token is never sent anywhere it was not meant for.
 */

import {
  describe,
  test,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from 'vitest';
import { createServer, Server, IncomingHttpHeaders } from 'node:http';
import { AddressInfo } from 'node:net';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createMockLogger } from '../helpers/mock-logger.js';
import {
  PluginClient,
  PluginClientError,
} from '../../../src/core/plugin-client.js';

describe('PluginClient auth token', () => {
  let server: Server;
  let url: string;
  let dir: string;
  let received: IncomingHttpHeaders[];

  beforeAll(async () => {
    server = createServer((req, res) => {
      received.push(req.headers);
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({ name: 'agentic-tools', version: '1', tools: [] })
        );
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    dir = mkdtempSync(join(tmpdir(), 'plugin-auth-'));
  });

  afterAll(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  beforeEach(() => {
    received = [];
  });

  test('sends no Authorization header when authTokenFile is not configured', async () => {
    const client = new PluginClient(
      { name: 'third-party', url },
      createMockLogger()
    );
    await client.describe();
    expect(received[0].authorization).toBeUndefined();
  });

  test('sends the token from the file and re-reads it on each request', async () => {
    const tokenFile = join(dir, 'token');
    writeFileSync(tokenFile, 'first-token\n');
    const client = new PluginClient(
      { name: 'agentic-tools', url, authTokenFile: tokenFile },
      createMockLogger()
    );

    await client.describe();
    writeFileSync(tokenFile, 'rotated-token');
    await client.invoke('kubectl_get', { resource: 'pods' });

    expect(received.map(h => h.authorization)).toEqual([
      'Bearer first-token',
      'Bearer rotated-token',
    ]);
  });

  test('fails without calling the plugin when the token file is missing', async () => {
    const client = new PluginClient(
      { name: 'agentic-tools', url, authTokenFile: join(dir, 'missing') },
      createMockLogger()
    );
    await expect(client.describe()).rejects.toBeInstanceOf(PluginClientError);
    await expect(client.describe()).rejects.toThrow(
      /Cannot read plugin auth token/
    );
    expect(received).toEqual([]);
  });

  test('fails when the token file is empty', async () => {
    const tokenFile = join(dir, 'empty');
    writeFileSync(tokenFile, '\n');
    const client = new PluginClient(
      { name: 'agentic-tools', url, authTokenFile: tokenFile },
      createMockLogger()
    );
    await expect(client.describe()).rejects.toThrow(/is empty/);
    expect(received).toEqual([]);
  });
});
