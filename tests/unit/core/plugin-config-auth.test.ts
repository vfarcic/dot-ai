/**
 * Unit Tests: authTokenFile in plugins.json
 *
 * The chart writes authTokenFile for the agentic-tools plugin. The parser must
 * carry it through to PluginConfig, leave it off plugins that do not set it,
 * and reject a malformed value rather than silently sending no token.
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

const files = new Map<string, string>();

vi.mock('node:fs', async importOriginal => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    existsSync: (p: string) => files.has(p),
    readFileSync: (p: string) => {
      const content = files.get(p);
      if (content === undefined) throw new Error(`ENOENT: ${p}`);
      return content;
    },
  };
});

const { PluginManager } = await import('../../../src/core/plugin-manager.js');

function setConfig(plugins: unknown): void {
  files.set('/etc/dot-ai/plugins.json', JSON.stringify(plugins));
}

describe('PluginManager.parsePluginConfig authTokenFile', () => {
  beforeEach(() => {
    files.clear();
  });

  test('carries authTokenFile through and omits it where unset', () => {
    setConfig([
      {
        name: 'agentic-tools',
        url: 'http://dot-ai-agentic-tools:8080',
        authTokenFile: '/var/run/secrets/dot-ai/agentic-tools/token',
      },
      { name: 'third-party', url: 'http://other:8080' },
    ]);

    const configs = PluginManager.parsePluginConfig();

    expect(configs).toEqual([
      {
        name: 'agentic-tools',
        url: 'http://dot-ai-agentic-tools:8080',
        timeout: undefined,
        required: undefined,
        authTokenFile: '/var/run/secrets/dot-ai/agentic-tools/token',
      },
      {
        name: 'third-party',
        url: 'http://other:8080',
        timeout: undefined,
        required: undefined,
      },
    ]);
    expect(configs[1]).not.toHaveProperty('authTokenFile');
  });

  test.each([[''], [42], [{ path: '/x' }]])(
    'rejects an invalid authTokenFile (%j)',
    value => {
      setConfig([
        { name: 'agentic-tools', url: 'http://p:8080', authTokenFile: value },
      ]);
      expect(() => PluginManager.parsePluginConfig()).toThrow(
        /invalid 'authTokenFile'/
      );
    }
  );
});
