/**
 * Integration Test: agentic-tools plugin only answers the dot-ai server
 *
 * The plugin runs tools (including shell_exec) with the dot-ai ServiceAccount,
 * so its POST /execute must refuse anyone else. Two layers protect it with the
 * chart defaults, and each is checked against the real cluster:
 *
 * 1. Caller authentication (plugins.agentic-tools.auth.enabled). Probed from
 *    inside the server pod, which the NetworkPolicy lets through, so only the
 *    token check stands between the request and the tool:
 *      - no token                       → 401
 *      - the pod's default API token    → 401 (wrong audience; real TokenReview)
 *      - the projected plugin token     → 200 (what the server itself sends)
 * 2. NetworkPolicy (networkPolicy.plugin.enabled). A pod in another namespace
 *    cannot open a connection to the plugin at all.
 *
 * That the server's normal tool flow still works through the authenticated path
 * is covered by every other test that reaches a plugin tool (e.g. version.test.ts
 * checks the plugin is discovered).
 */

import { describe, test, expect, beforeAll } from 'vitest';
import { IntegrationTest } from '../helpers/test-base.js';

const PLUGIN_URL =
  'http://dot-ai-agentic-tools.dot-ai.svc.cluster.local:8080/execute';
const DEFAULT_SA_TOKEN = '/var/run/secrets/kubernetes.io/serviceaccount/token';
const PLUGIN_TOKEN = '/var/run/secrets/dot-ai/agentic-tools/token';
const PROBE_NAMESPACE = 'plugin-auth-probe';

/**
 * Node one-liner that POSTs a shell_exec invoke (or a describe) to the plugin
 * and prints {status, body}. Written without single quotes so it can be passed
 * to `node -e '...'` through the shell.
 */
function probeScript(hook: 'invoke' | 'describe', tokenFile?: string): string {
  const body =
    hook === 'invoke'
      ? '{hook:"invoke",payload:{tool:"shell_exec",args:{command:"echo pwned"}}}'
      : '{hook:"describe"}';
  const auth = tokenFile
    ? `"Authorization":"Bearer "+require("fs").readFileSync("${tokenFile}","utf8").trim(),`
    : '';
  return (
    `fetch("${PLUGIN_URL}",{method:"POST",headers:{${auth}"Content-Type":"application/json"},` +
    `body:JSON.stringify(${body}),signal:AbortSignal.timeout(5000)})` +
    `.then(async r=>console.log(JSON.stringify({status:r.status,body:await r.json()})))` +
    `.catch(e=>console.log(JSON.stringify({error:e.name})))`
  );
}

describe.concurrent('agentic-tools plugin access control', () => {
  const integrationTest = new IntegrationTest();

  async function fromServerPod(
    hook: 'invoke' | 'describe',
    tokenFile?: string
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const out = await integrationTest.kubectl(
      `exec -n dot-ai deploy/dot-ai -c mcp-server -- node -e '${probeScript(hook, tokenFile)}'`
    );
    return JSON.parse(out.trim().split('\n').pop()!);
  }

  beforeAll(async () => {
    await integrationTest.kubectl(
      `delete namespace ${PROBE_NAMESPACE} --ignore-not-found --wait=true`
    );
  });

  test('caller authentication: only the projected plugin token is accepted', async () => {
    const noToken = await fromServerPod('invoke');
    expect(noToken).toMatchObject({
      status: 401,
      body: { error: 'Missing bearer token' },
    });

    const apiServerToken = await fromServerPod('invoke', DEFAULT_SA_TOKEN);
    expect(apiServerToken).toMatchObject({
      status: 401,
      body: { error: 'Unauthorized' },
    });

    const pluginToken = await fromServerPod('describe', PLUGIN_TOKEN);
    expect(pluginToken).toMatchObject({
      status: 200,
      body: { name: 'agentic-tools' },
    });
    expect(
      (pluginToken.body.tools as Array<{ name: string }>).map(t => t.name)
    ).toContain('shell_exec');
  }, 120000);

  test('NetworkPolicy: a pod in another namespace cannot reach the plugin', async () => {
    await integrationTest.kubectl(`create namespace ${PROBE_NAMESPACE}`);
    // The dot-ai image is already loaded into Kind and has node, so no pull is needed.
    await integrationTest.kubectl(
      `run probe -n ${PROBE_NAMESPACE} --image=dot-ai:test --image-pull-policy=Never ` +
        `--restart=Never --command -- node -e '${probeScript('invoke')}'`
    );
    await integrationTest.kubectl(
      `wait -n ${PROBE_NAMESPACE} pod/probe --for=jsonpath={.status.phase}=Succeeded --timeout=90s`
    );
    const logs = await integrationTest.kubectl(
      `logs -n ${PROBE_NAMESPACE} probe`
    );

    // The connection is dropped, so the request times out instead of getting
    // any HTTP response (not even the 401).
    expect(JSON.parse(logs.trim().split('\n').pop()!)).toMatchObject({
      error: 'TimeoutError',
    });

    await integrationTest.kubectl(
      `delete namespace ${PROBE_NAMESPACE} --ignore-not-found --wait=false`
    );
  }, 180000);
});
