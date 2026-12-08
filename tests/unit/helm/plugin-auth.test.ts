/**
 * Unit Test: agentic-tools caller authentication and NetworkPolicies render correctly.
 *
 * plugins.agentic-tools.auth.enabled is the user-facing contract (CLAUDE.md rule 7);
 * the projected token, the plugins.json authTokenFile, the plugin env vars and the
 * TokenReview RBAC are the internal details that must move together. If any one of
 * them is missing the server cannot reach the plugin, so each case checks them all.
 *
 * The bring-your-own-ServiceAccount case matters for existing users: the chart must
 * grant the TokenReview permission to their ServiceAccount, or upgrading breaks them.
 */

import { describe, test, expect } from 'vitest';
import { execFileSync } from 'child_process';
import * as yaml from 'js-yaml';

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function render(setValues: string[] = []): Doc[] {
  // No shell: each --set flag and its value is its own argv element.
  const output = execFileSync(
    'helm',
    [
      'template',
      'rel',
      './charts',
      '--namespace',
      'dot-ai',
      ...setValues.flatMap(v => ['--set', v]),
    ],
    { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  return (yaml.loadAll(output) as Doc[]).filter(Boolean);
}

function find(docs: Doc[], kind: string, name: string): Doc | undefined {
  return docs.find(d => d.kind === kind && d.metadata?.name === name);
}

function pluginsJson(docs: Doc[]): Array<Record<string, unknown>> {
  return JSON.parse(
    find(docs, 'ConfigMap', 'rel-dot-ai-plugins')!.data['plugins.json']
  );
}

function pluginEnv(docs: Doc[]): Record<string, string> {
  const container = find(docs, 'Deployment', 'rel-agentic-tools')!.spec.template
    .spec.containers[0];
  return Object.fromEntries(
    (container.env as Array<{ name: string; value: string }>).map(e => [
      e.name,
      e.value,
    ])
  );
}

function serverPod(docs: Doc[]): Doc {
  return find(docs, 'Deployment', 'rel-dot-ai')!.spec.template.spec;
}

describe('agentic-tools caller authentication', () => {
  test('is on by default and wires every piece together', () => {
    const docs = render();

    expect(pluginsJson(docs)).toEqual([
      {
        name: 'agentic-tools',
        url: 'http://rel-agentic-tools:8080',
        authTokenFile: '/var/run/secrets/dot-ai/agentic-tools/token',
      },
    ]);

    const pod = serverPod(docs);
    expect(pod.volumes).toContainEqual({
      name: 'agentic-tools-token',
      projected: {
        sources: [
          {
            serviceAccountToken: {
              audience: 'dot-ai-agentic-tools',
              expirationSeconds: 3600,
              path: 'token',
            },
          },
        ],
      },
    });
    expect(pod.containers[0].volumeMounts).toContainEqual({
      name: 'agentic-tools-token',
      mountPath: '/var/run/secrets/dot-ai/agentic-tools',
      readOnly: true,
    });

    expect(pluginEnv(docs)).toMatchObject({
      DOT_AI_PLUGIN_AUTH_ENABLED: 'true',
      DOT_AI_PLUGIN_AUTH_AUDIENCE: 'dot-ai-agentic-tools',
      DOT_AI_PLUGIN_AUTH_ALLOWED_USERNAMES:
        'system:serviceaccount:dot-ai:rel-dot-ai',
    });

    expect(find(docs, 'ClusterRole', 'rel-dot-ai-plugin-auth')!.rules).toEqual([
      {
        apiGroups: ['authentication.k8s.io'],
        resources: ['tokenreviews'],
        verbs: ['create'],
      },
    ]);
    expect(
      find(docs, 'ClusterRoleBinding', 'rel-dot-ai-plugin-auth')!.subjects
    ).toEqual([
      { kind: 'ServiceAccount', name: 'rel-dot-ai', namespace: 'dot-ai' },
    ]);
  });

  test('grants TokenReview to a ServiceAccount the user brings', () => {
    const docs = render([
      'serviceAccount.create=false',
      'serviceAccount.name=my-ro',
    ]);

    expect(find(docs, 'ClusterRole', 'rel-dot-ai')).toBeUndefined();
    expect(
      find(docs, 'ClusterRoleBinding', 'rel-dot-ai-plugin-auth')!.subjects
    ).toEqual([{ kind: 'ServiceAccount', name: 'my-ro', namespace: 'dot-ai' }]);
    expect(pluginEnv(docs)).toMatchObject({
      DOT_AI_PLUGIN_AUTH_ALLOWED_USERNAMES:
        'system:serviceaccount:dot-ai:my-ro',
    });
  });

  test('can be turned off, which renders none of the pieces', () => {
    const docs = render(['plugins.agentic-tools.auth.enabled=false']);

    expect(pluginsJson(docs)).toEqual([
      { name: 'agentic-tools', url: 'http://rel-agentic-tools:8080' },
    ]);
    expect(serverPod(docs).volumes.map((v: Doc) => v.name)).not.toContain(
      'agentic-tools-token'
    );
    expect(pluginEnv(docs)).toMatchObject({
      DOT_AI_PLUGIN_AUTH_ENABLED: 'false',
    });
    expect(pluginEnv(docs)).not.toHaveProperty('DOT_AI_PLUGIN_AUTH_AUDIENCE');
    expect(find(docs, 'ClusterRole', 'rel-dot-ai-plugin-auth')).toBeUndefined();
  });

  test('does not send the token to an externally deployed agentic-tools', () => {
    const docs = render([
      'plugins.agentic-tools.image=null',
      'plugins.agentic-tools.endpoint=http://elsewhere:8080',
    ]);
    expect(pluginsJson(docs)).toEqual([
      { name: 'agentic-tools', url: 'http://elsewhere:8080' },
    ]);
    expect(find(docs, 'ClusterRole', 'rel-dot-ai-plugin-auth')).toBeUndefined();
  });

  test('does not send the token to an endpoint override, even with the default image kept', () => {
    // Helm keeps the default image when only endpoint is overridden, so the
    // chart still deploys and protects its own plugin, but the server talks to
    // the endpoint, which must not receive the server's token.
    const docs = render([
      'plugins.agentic-tools.endpoint=http://elsewhere:8080',
    ]);

    expect(pluginsJson(docs)).toEqual([
      { name: 'agentic-tools', url: 'http://elsewhere:8080' },
    ]);
    expect(serverPod(docs).volumes.map((v: Doc) => v.name)).not.toContain(
      'agentic-tools-token'
    );
    expect(pluginEnv(docs)).toMatchObject({
      DOT_AI_PLUGIN_AUTH_ENABLED: 'true',
    });
    expect(find(docs, 'ClusterRole', 'rel-dot-ai-plugin-auth')).toBeDefined();
  });

  test('renders when the auth map is removed', () => {
    const docs = render(['plugins.agentic-tools.auth=null']);
    expect(pluginEnv(docs)).toMatchObject({
      DOT_AI_PLUGIN_AUTH_ENABLED: 'false',
    });
  });
});

describe('networkPolicy', () => {
  test('restricts the plugin to the dot-ai server by default, and only the plugin', () => {
    const docs = render();
    const policies = docs.filter(d => d.kind === 'NetworkPolicy');

    expect(policies.map(p => p.metadata.name)).toEqual(['rel-agentic-tools']);
    expect(policies[0].spec).toEqual({
      podSelector: {
        matchLabels: {
          'app.kubernetes.io/name': 'agentic-tools',
          'app.kubernetes.io/instance': 'rel',
        },
      },
      policyTypes: ['Ingress'],
      ingress: [
        {
          from: [
            {
              podSelector: {
                matchLabels: {
                  'app.kubernetes.io/name': 'dot-ai',
                  'app.kubernetes.io/instance': 'rel',
                },
              },
            },
          ],
          ports: [{ protocol: 'TCP', port: 8080 }],
        },
      ],
    });

    // The policy's peer selector must match the server pod's actual labels.
    expect(
      find(docs, 'Deployment', 'rel-dot-ai')!.spec.template.metadata.labels
    ).toMatchObject(
      policies[0].spec.ingress[0].from[0].podSelector.matchLabels
    );
  });

  test('covers Qdrant and local embeddings only when opted in', () => {
    const docs = render([
      'networkPolicy.dataServices.enabled=true',
      'localEmbeddings.enabled=true',
    ]);
    const names = docs
      .filter(d => d.kind === 'NetworkPolicy')
      .map(p => p.metadata.name);
    expect(names).toEqual([
      'rel-agentic-tools',
      'rel-qdrant',
      'rel-local-embeddings',
    ]);

    const qdrant = find(docs, 'NetworkPolicy', 'rel-qdrant')!;
    expect(
      qdrant.spec.ingress[0].from.map((f: Doc) => f.podSelector.matchLabels)
    ).toEqual([
      {
        'app.kubernetes.io/name': 'dot-ai',
        'app.kubernetes.io/instance': 'rel',
      },
      {
        'app.kubernetes.io/name': 'agentic-tools',
        'app.kubernetes.io/instance': 'rel',
      },
      {
        'app.kubernetes.io/name': 'qdrant',
        'app.kubernetes.io/instance': 'rel',
      },
    ]);
    // The selector must match the Qdrant subchart's pod labels.
    expect(
      find(docs, 'StatefulSet', 'rel-qdrant')!.spec.template.metadata.labels
    ).toMatchObject(qdrant.spec.podSelector.matchLabels);
  });

  test('follows a Qdrant nameOverride so the policy still selects the Qdrant pods', () => {
    const docs = render([
      'networkPolicy.dataServices.enabled=true',
      'qdrant.nameOverride=private-vector',
    ]);
    const policy = find(docs, 'NetworkPolicy', 'rel-private-vector')!;
    const sts = docs.find(d => d.kind === 'StatefulSet')!;
    expect(sts.spec.template.metadata.labels).toMatchObject(
      policy.spec.podSelector.matchLabels
    );
    expect(policy.spec.podSelector.matchLabels).toEqual({
      'app.kubernetes.io/name': 'private-vector',
      'app.kubernetes.io/instance': 'rel',
    });
  });

  test('can be turned off entirely', () => {
    const docs = render(['networkPolicy.plugin.enabled=false']);
    expect(docs.filter(d => d.kind === 'NetworkPolicy')).toEqual([]);
  });

  test('renders when the networkPolicy map is removed', () => {
    expect(
      render(['networkPolicy=null']).filter(d => d.kind === 'NetworkPolicy')
    ).toEqual([]);
  });
});
