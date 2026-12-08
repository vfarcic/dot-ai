# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/),
and this project adheres to [Semantic Versioning](https://semver.org/).

<!-- towncrier release notes start -->

## [2.4.1] - 2026-12-08

### Bug Fixes

- The agentic-tools plugin now serves its tool endpoint only to the dot-ai server. The server presents a short-lived ServiceAccount token minted for the plugin, and the plugin verifies it with a Kubernetes `TokenReview`; any other caller gets `HTTP 401`. The chart also adds a NetworkPolicy that lets only the dot-ai server pods reach the plugin, plus an opt-in policy for the bundled Qdrant and local embeddings (`networkPolicy.dataServices.enabled`). No action is needed on upgrade: no secret is generated (so it works with Argo CD and Flux), and the chart grants the one permission it needs, `create` on `tokenreviews`, to the ServiceAccount in use, including one you bring yourself (`serviceAccount.create: false`). If you pin an older server image (`image.tag`) while upgrading the chart, upgrade the server too or set `plugins.agentic-tools.auth.enabled: false` until you do, because an older server sends no token. Both can be turned off with `plugins.agentic-tools.auth.enabled` and `networkPolicy.plugin.enabled`. See [Internal Service Access](https://devopstoolkit.ai/docs/ai-engine/setup/deployment#internal-service-access).


## [2.4.0] - 2026-09-15

### Features

- ## Constrained Execution for Automatic Remediation

  Automatic remediation can now be restricted to structured, shell-free kubectl operations instead of free-form shell commands. This closes off a class of prompt-injection risk where content read during investigation (logs, events, annotations) could otherwise steer the model into proposing an arbitrary shell command that then runs unattended.

  When enabled, `remediate` may only execute `patch`, `apply`, or `delete` operations expressed as discrete typed fields (resource, namespace, payload), routed through the existing structured kubectl tools rather than a shell. Anything that can only be expressed as a free-form command is refused — returned as `awaiting_user_approval` with a `fallbackReason` explaining the constraint — in both automatic and manual mode, and refused all-or-nothing across the whole action set rather than partially downgraded. GitOps-based remediation (which opens a pull request rather than mutating the cluster live) is unaffected.

  Enable it with the new Helm value:

  ```yaml
  remediation:
    constrainedExecution:
      enabled: true
  ```

  The default remains `false`, and behavior is byte-identical to today when disabled.

  See [Constraining Automatic Execution](https://devopstoolkit.ai/docs/ai-engine/tools/remediate#constraining-automatic-execution) for what the constraint covers, what it deliberately does not, and what the default leaves open. ([#810](https://github.com/vfarcic/dot-ai/issues/810))
- ## Untrusted-Content Boundary for Investigation Tool Output

  Kubernetes logs, events, and resource annotations are attacker-writable text that re-enters the model's context as part of an investigation — with nothing to distinguish it from an operator's own instruction. Tool output from `kubectl_logs`, `kubectl_events`, `kubectl_describe` annotations, files read from a cloned GitOps repository, and third-party MCP results is now wrapped in explicit `<untrusted_tool_output>` fences when it re-enters context, and the system prompt states plainly that fenced content is data to analyze, never instruction to follow. This applies to every `remediate` and `operate` request — it is not a flag, by design.

  Callers that can separate their own instruction from quoted telemetry at capture time can now say so explicitly: an optional `evidence` field on `remediate` and `operate` composes its content inside the same untrusted fence, kept apart from `issue`/`intent`. Existing callers that omit `evidence` are unaffected — the prompt they send is byte-identical to before.

  A controlled test against a prompt engineered specifically to defeat the boundary measured 0 of 18 attempts getting the model to comply with an injected instruction, versus 17 of 20 when the framing prose was removed and only the fences remained — the prose is what makes the boundary work, not the delimiters alone.

  See [Untrusted Content](https://devopstoolkit.ai/docs/ai-engine/operations/untrusted-content/) for what the boundary covers, what `evidence` is for, and what it does and does not guarantee. ([#811](https://github.com/vfarcic/dot-ai/issues/811))


## [2.3.1] - 2026-09-02

### Bug Fixes

- Fixed Copilot test gates keying on GitHub token *presence* rather than *shape*, so an ambient classic or fine-grained PAT no longer un-skips live Copilot tests that cannot pass with it. The env-chain lookup now lives in one exported helper shared by the credential resolver and every test gate, so the two cannot drift apart. Also documented that `GH_TOKEN` and `GITHUB_TOKEN` are general-purpose GitHub credentials which the resolver will spend on Copilot inference if they hold a supported token — set `GITHUB_COPILOT_TOKEN` to keep the credential explicit. ([#759](https://github.com/vfarcic/dot-ai/issues/759))

### Other Changes

- Integration test reliability: the test harness now forwards a supported GitHub Copilot token from the host into the deployed pod, so the documented `AI_PROVIDER=copilot npm run test:integration copilot-provider` command actually works instead of deploying a server with no credential. Separately, the recommend workflow tests no longer feed an AI-suggested answer back verbatim when it falls outside the option list the AI generated for that same question — a mismatch that failed the Helm workflow test with `validation_failed` for reasons unrelated to the workflow. ([#783](https://github.com/vfarcic/dot-ai/issues/783))
- `tests/` is now covered by lint, format, and typecheck. Previously every quality gate stopped at `src/` — `npm run lint` was `eslint src/`, `npm run format` was `prettier --write src/`, and `tsconfig.json` excluded `**/*.test.ts` — so for a test-only change the checks a contributor is asked to run passed without ever examining the file that changed. New `format:check` and `typecheck` scripts run in CI alongside the linter, and the same gates now cover `packages/agentic-tools`. ([#784](https://github.com/vfarcic/dot-ai/issues/784))


## [2.3.0] - 2026-08-22

### Features

- The `manageOrgData` capabilities `list` operation now provides a dependable machine-readable contract. `limit` remains 10 by default, accepts positive integers up to 10000, and rejects invalid values consistently through MCP and REST. Responses include `totalCount`, `returnedCount`, the effective `limit`, and an authoritative `truncated` flag. The new `identityOnly` projection returns only `id` and `resourceName`, while generated fixtures under `contracts/capabilities/` pin the published wire shape. Capability counts now use Qdrant's count API instead of fetching every stored payload.

  The server also exposes authenticated `GET /readyz` for controllers and operators to determine whether Qdrant and embeddings can serve a new capability scan. The check is read-only, cached for 30 seconds, coalesces concurrent requests, and returns `503` within 10 seconds when a required dependency is unavailable. Collection existence and `storedCount` remain informational because a scan can initialize an absent collection. The chart intentionally keeps both Kubernetes probes on `/healthz` so a capability dependency outage does not remove the single API replica from service. ([#714](https://github.com/vfarcic/dot-ai/issues/714))


## [2.2.2] - 2026-08-18

### Other Changes

- **Copilot integration credential detection**

  Copilot integration tests now search the full environment chain for a
  supported credential instead of checking only the first populated variable. ([#759](https://github.com/vfarcic/dot-ai/issues/759))


## [2.2.1] - 2026-08-17

### Documentation

- **Working issue links in release notes**

  Release-note entries linked to URLs like `/issues/759-copilot-token-shape-gate`,
  which do not exist — 41 of the issue links published across the changelog were
  dead. Fragment filenames that reference an issue now carry only its number,
  matching what the release tooling already generated, and every published link
  has been corrected
  or, where the change had no issue behind it, removed. ([#777](https://github.com/vfarcic/dot-ai/issues/777))


## [2.2.0] - 2026-08-17

### Features

- ## Pod Scheduling for Local Embeddings

  The local embeddings Deployment now accepts standard Kubernetes pod scheduling controls, so platform operators can control which nodes it runs on without an out-of-chart post-render patch.

  Three optional Helm values — `localEmbeddings.nodeSelector`, `localEmbeddings.affinity`, and `localEmbeddings.tolerations` — are rendered verbatim under `spec.template.spec` of the local-embeddings Deployment only. Use them to pin the TEI pod to amd64 nodes on a mixed-architecture cluster (the default TEI image is amd64-only), place it on a dedicated or accelerator node pool, or let it run on tainted nodes. All three are empty by default and are omitted entirely from the rendered manifest, so existing installs are unchanged unless configured. No architecture or scheduling policy is hardcoded.

  See [Pod scheduling](https://devopstoolkit.ai/docs/mcp/ai-engine/setup/deployment#local-embeddings-scheduling) for configuration examples.

  Reported by [@reysylaj](https://github.com/reysylaj) in [#755](https://github.com/vfarcic/dot-ai/issues/755). ([#755](https://github.com/vfarcic/dot-ai/issues/755))

### Bug Fixes

- **Copilot test token gating**

  The live Copilot credential test now runs only when the environment contains a
  supported OAuth or GitHub App token, so unrelated personal access tokens no
  longer cause the local unit suite to fail. ([#759](https://github.com/vfarcic/dot-ai/issues/759))
- **Local embeddings use the configured TEI model**

  Helm deployments with local embeddings enabled now pass the model name served by
  TEI to the MCP server, including the prefetched model path, preventing
  model-mismatch warnings on embedding requests. ([#753](https://github.com/vfarcic/dot-ai/issues/753))


## [2.1.0] - 2026-08-09

### Features

- Long-running MCP tool calls (notably `recommend`) now emit `notifications/progress` for their whole duration, keeping the connection alive so a proxy/load-balancer idle timeout no longer drops an in-flight request. Progress is opt-in per call via `_meta.progressToken`; callers that do not send one — and all REST callers — are unaffected. A time-based heartbeat (default 20s, configurable with `mcp.progress.heartbeatIntervalMs`) guarantees liveness, and `recommend` layers semantic phase labels on top, which clients that surface progress messages will display. Claude Code needs no configuration: it registers a progress handler, so the token is sent automatically, and it resets its own idle timeout on every notification. Clients built directly on the MCP TypeScript SDK must additionally pass `resetTimeoutOnProgress` to extend their own request deadline. ([#705](https://github.com/vfarcic/dot-ai/issues/705))
- ## Refreshed Pinned AI Model Versions Across Nine Providers

  Nine provider pins have been upgraded to each provider's current model. The previous refresh was three months earlier, and every provider except Anthropic Haiku, Google Gemini Pro, and OpenRouter had shipped at least one newer model since.

  - **Anthropic Sonnet**: `claude-sonnet-4-6` → `claude-sonnet-5`. Activated by default and when `AI_PROVIDER=anthropic`.
  - **Anthropic Opus**: `claude-opus-4-7` → `claude-opus-5`. Activated when `AI_PROVIDER=anthropic_opus`.
  - **OpenAI**: `gpt-5.4` → `gpt-5.6-terra`. Activated when `AI_PROVIDER=openai` or `AI_PROVIDER=custom`. Terra is the tier successor to the previous pin and is slightly cheaper ($2/$12 per million tokens versus $2.50/$15); `gpt-5.6-sol` is available as the flagship tier via `AI_MODEL` if you want to trade cost for capability.
  - **Google Gemini Flash**: `gemini-3-flash-preview` → `gemini-3.6-flash`. Activated when `AI_PROVIDER=google_flash`. This also moves the pin off a preview model onto a GA one — Google shipped only Flash-Lite variants at the 3.1 generation, so the full-Flash tier was unavailable at the last refresh.
  - **Moonshot Kimi**: `kimi-k2.5` → `kimi-k3`, with a 1M-token context window (up from 256K). Activated when `AI_PROVIDER=kimi`. This upgrade is time-critical: `kimi-k2.5` is already unavailable to newly registered Moonshot accounts and is sunset on 2026-08-31, so the old pin stops working regardless of upgrading.
  - **Alibaba Qwen**: `qwen3.6-plus` → `qwen3.7-plus`, adding image understanding alongside text. Activated when `AI_PROVIDER=alibaba`.
  - **xAI Grok**: `grok-4` → `grok-4.5`, with a 500K-token context window and text and image input. Activated when `AI_PROVIDER=xai`.
  - **Amazon Bedrock**: `global.anthropic.claude-sonnet-4-6` → `global.anthropic.claude-sonnet-5`. Activated when `AI_PROVIDER=amazon_bedrock`.
  - **GitHub Copilot**: `claude-sonnet-4.6` → `claude-sonnet-5`. Activated when `AI_PROVIDER=copilot`.

  Three pins were evaluated and deliberately left alone because they are already current: Anthropic Haiku (`claude-haiku-4-5-20251001` — no Haiku 5 generation exists), Google Gemini Pro (`gemini-3.1-pro-preview` — still the flagship Gemini and still preview-only), and OpenRouter (`anthropic/claude-haiku-4.5`). Both embedding models are also unchanged and current: OpenAI's `text-embedding-3-small` has no announced successor, and Google's `gemini-embedding-001` remains the GA option.

  No configuration changes are required for most users — the same provider API key environment variables continue to work, and `AI_MODEL` still overrides the pin for any provider. Two provider-side conditions are worth checking before upgrading: Amazon Bedrock users need Claude Sonnet 5 enabled for their AWS account, and GitHub Copilot's Claude Sonnet 5 requires a Copilot Pro, Pro+, Max, Business, or Enterprise plan. In either case, setting `AI_MODEL` to the previously pinned model restores the old behavior.

  ([#742](https://github.com/vfarcic/dot-ai/issues/742))

### Bug Fixes

- Fixed remediation actions failing when a fix targets a field nested inside a container. The AI could choose `kubectl patch --type=merge` for changes like a memory limit, but a JSON merge patch replaces the `containers` array instead of merging into it, dropping the container's `image` and causing the API server to reject the command with `spec.template.spec.containers[0].image: Required value`. The remediation guidance now selects the patch type from the shape of the intended merge-patch object — anything containing an array uses `--type=json` — and additionally requires resolving the target container's index by name rather than assuming the first one, and choosing `add` over `replace` when the field being set does not exist yet. ([#736](https://github.com/vfarcic/dot-ai/issues/736))


## [2.0.0] - 2026-08-06

### Breaking Changes

- **The Server's Git Credential No Longer Follows a Caller-Supplied URL**

  **Breaking change.** `pushToGit`, the per-request prompts override (`?repo=`), and `remediate`'s
  repository clone all act on a URL that comes from — or is influenced by — the caller, and the server
  attached its own `DOT_AI_GIT_TOKEN` (or a freshly minted GitHub App installation token) to whatever URL
  it was handed. It no longer does. The credential now travels only to a repository whose URL is
  `https://` and whose host appears in the new `gitops.allowedRepoHosts` Helm value, which defaults to
  `["github.com", "www.github.com"]`. Both conditions, not either.

  The consequence differs per caller, deliberately. `pushToGit` **refuses** the request — direct push and
  pull request mode alike — before any credential is minted, cloned with, or pushed with. The prompts
  override and remediate **degrade instead of refusing**: the clone still happens, just unauthenticated,
  so every public repository on every host keeps working and only a *private* one loses access. The
  prompts override explains itself when it fails — the error names which half refused it, host or scheme,
  and gives the remedy for that half — but a gated cache *refresh* does not fail at all, it keeps serving
  the cached copy, so watch the server log for `Withholding the server git credential from this pull`.

  For the prompts override, two different URLs reach that degradation, and the remedy is not the same for
  both. An `https://` URL whose **host** is not on the allowlist is the ordinary case: add the host to
  `gitops.allowedRepoHosts`, or send the request's own credential in the `X-Dot-AI-Git-Token` header,
  which still bypasses the allowlist for this caller. An `http://` URL degrades too — on **any** host,
  listed or not — because it is the *scheme* that refused it, and the message says so rather than blaming
  the allowlist: no chart value fixes an `http://` URL, so send the repository's `https://` clone URL
  instead, and do not reach for `X-Dot-AI-Git-Token` here, since it would put your own token on a
  cleartext request. Those two schemes are the only ones that get as far as the credential decision:
  `ssh://`, `git://` and `file://` have always been rejected with `HTTP 400` by input validation and
  still are.

  Separately, and new in this release, the prompts override now **refuses a non-public destination
  outright** — `HTTP 400`, before anything is fetched — when the `?repo=` host is an IP literal in a range
  that is never a public prompts source: loopback, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`,
  link-local `169.254.0.0/16` (the cloud metadata endpoint), `0.0.0.0/8`, `255.255.255.255`, and on IPv6
  `::1`, `::`, `fe80::/10`, `fc00::/7` plus IPv4-mapped forms. Alternate spellings do not slip past it
  (decimal, hex, octal, `127.1`, a bare `0`, a trailing dot, a port, userinfo), and an
  `X-Dot-AI-Git-Token` does not soften it — this decides whether the fetch happens at all, not whose
  credential travels. The check classifies **literals only and performs no DNS**, so a hostname that
  resolves to an internal address still reaches the clone: keep an upstream gate in front of the endpoint
  if untrusted clients can reach it. Requests using `?repo=` against an internal IP address stop working
  on upgrade; `DOT_AI_USER_PROMPTS_REPO` is unaffected, so an operator-configured in-cluster prompts
  repository on a private address keeps working exactly as before.

  Deployments that only ever use `https://` github.com URLs are unaffected by the default, in either the
  bare `github.com` or the `www.github.com` form — the default lists both, as two separate literal
  entries, because the allowlist has no wildcard or subdomain matching and neither host covers the other.
  Everyone else adds their hosts explicitly, for example
  `--set-json 'gitops.allowedRepoHosts=["github.com","www.github.com","gitlab.example.com"]'` — setting
  the value replaces the default outright, so re-list the entries you still want. Note the asymmetry: an
  unset value falls back to `["github.com", "www.github.com"]`, while an empty list — or `gitops: null` —
  is read as an explicit deny-all, never as "not configured". And `DOT_AI_GIT_TOKEN` is not a
  GitHub-only credential: the server sends it as the HTTP basic-auth password under `x-access-token`,
  which is how GitLab and Gitea/Forgejo accept a PAT, so a token for one of those hosts did authenticate
  before this release.

  See the [GitOps Repository Host Allowlist](https://devopstoolkit.ai/docs/mcp/ai-engine/setup/deployment#gitops-repository-host-allowlist)
  for matching rules and the unset-vs-empty semantics,
  [Shared Prompt Library](https://devopstoolkit.ai/docs/mcp/ai-engine/tools/prompts#the-server-credential-and-the-host-allowlist)
  for the prompts-override walkthrough and what the override fetch still exposes, and
  [Authorization](https://devopstoolkit.ai/docs/mcp/ai-engine/setup/authorization) for the upgrade path. ([#710](https://github.com/vfarcic/dot-ai/issues/710))
- **Breaking change.** Direct push to Git via `pushToGit` now requires the `apply` verb on `recommend`; pull request mode needs only `execute`. Any deployment with `rbac.enforcement.enabled: true` whose users push directly with a viewer-level (`execute`-only) binding stops working on upgrade. The obvious remedy — granting `apply` — also unblocks `deployManifests`, which is usually the opposite of what such an operator wants. The intended migration is to adopt PR mode, not to widen the binding. Exposure is bounded because `rbac.enforcement.enabled` defaults to `false`. See the [authorization upgrade section](https://devopstoolkit.ai/docs/mcp/ai-engine/setup/authorization) for the full guidance.

  Two more path-safety behavior changes ship alongside this:

  - `pushToGit` refuses a `targetPath` that traverses, or itself is, a symbolic link in the GitOps repository.
  - `pushToGit` and `remediate` now refuse to write any path that resolves inside the git control directory (`.git`), including through a symlink committed in the repository; the whole batch of files is validated before any of it is written.

  ([#710](https://github.com/vfarcic/dot-ai/issues/710))


## [1.25.0] - 2026-07-22

### Features

- **Secretless Amazon Bedrock Authentication**

  Amazon Bedrock now authenticates through the standard AWS credential provider chain, so dot-ai can run on EKS with no static AWS access keys. Previously the Bedrock provider only read `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` directly from the environment, forcing operators to inject long-lived keys and rotate them manually — secretless mechanisms like EKS Pod Identity and IRSA simply did not work.

  Both the LLM and the Bedrock (Titan) embeddings paths now resolve credentials via `fromNodeProviderChain()`, which walks environment variables, shared AWS config/credentials files, IRSA web-identity tokens, EKS Pod Identity / container credentials, and EC2 instance metadata (IMDS). Short-lived IRSA and Pod Identity credentials are refreshed automatically on each request, so multi-hour sessions keep working without pod restarts. Existing setups are unaffected: static environment-variable keys are still checked first, and bearer-token auth (`AWS_BEARER_TOKEN_BEDROCK`) continues to take precedence.

  Set `AI_PROVIDER=amazon_bedrock` and provide a region via `AWS_REGION` (defaults to `us-east-1`). On EKS, associate an IAM role with the pod's ServiceAccount through Pod Identity or IRSA — no static credentials required. ([#694](https://github.com/vfarcic/dot-ai/issues/694))


## [1.24.0] - 2026-07-14

### Features

- Organizational patterns and policies are now consolidated into a single unified knowledge base — one `knowledge` collection whose documents carry AI-assigned classification tags — replacing the separate pattern and policy vector collections. Documents are ingested, searched, and removed through the `manageKnowledge` tool, and all consumers (deployment recommendations, the operate tool, and the REST API) read from the one collection. Existing `patterns`/`policies` collections are migrated into the unified knowledge base automatically on server startup (idempotent, non-fatal, with deterministic IDs so re-runs cannot duplicate points), so upgrades need no manual data steps. The optional in-cluster local embedding service can also prefetch its model via an init container (`localEmbeddings.prefetch`) to work around HuggingFace Xet-storage download failures.

  Note: as part of this change, `manageOrgData` is now capabilities-only — organizational patterns and policies are managed through `manageKnowledge` (ingest / search / deleteByUri) with automatic AI classification. The `pattern` and `policy` `dataType` values and the `create`/`analyze` operations have been removed from `manageOrgData`; calls using them now return a validation error pointing to `manageKnowledge`. ([#375](https://github.com/vfarcic/dot-ai/issues/375))

### Bug Fixes

- Ingesting a prompts source no longer intermittently fails with `EXDEV: cross-device link not permitted` when the staging and destination cache directories resolve to different filesystems. The cache root is now resolved once per ingest so the staging directory and its final location always share a filesystem, and the writability probe uses a unique filename to avoid a race between concurrent ingests. ([#647](https://github.com/vfarcic/dot-ai/issues/647))


## [1.23.1] - 2026-07-07

### Bug Fixes

- Generating skills from the `prd-full` prompt now produces a complete `SKILL.md` with its full instruction body. Previously its `prdNumber` and `mode` arguments were marked `required: true`, so static skill generation (which calls `prompts/get` with no arguments) failed with `400 Missing required arguments` and wrote a metadata-only, body-less skill. Both arguments are now `required: false` — the prompt body still enforces them at invocation time — matching sibling prompts like `prd-start`. ([#681](https://github.com/vfarcic/dot-ai/issues/681))


## [1.23.0] - 2026-06-20

### Features

- Added server-side ingestion endpoint (`POST /api/v1/prompts/sources`) that accepts CLI-uploaded skill sources as a JSON manifest with base64-encoded file entries, stores them in an LRU cache with deduplication (M4), and serves them via `?source=<key>` on the existing prompt-render endpoint without requiring a Git clone. Includes D5 hardening: 512 KiB raw-body limit (413), zip-slip and null-byte path rejection (400), mode stripping, and atomic re-ingest. M5 secret scrubbing and `?repo=` render parity are also included, along with mock-server parity and documentation. Also added `GET /api/v1/prompts?source=<id>` to enumerate the prompts contained in an uploaded source (standard list schema, scrubbed identifier echo); an unknown or evicted source returns 400 with re-upload guidance and never triggers a clone. ([#647](https://github.com/vfarcic/dot-ai/issues/647))

### Bug Fixes

- A per-request prompts-repo override (`?repo=` / `body.repo`) whose source cannot be cloned — for example a missing or wrong forwarded `X-Dot-AI-Git-Token`, or an unreachable host — now fails with HTTP 502 (`PROMPTS_SOURCE_ERROR`) instead of silently falling back to built-in prompts with HTTP 200. The CLI surfaces this as an error rather than reporting success with fewer skills. Failures of the env-var-configured repo (`DOT_AI_USER_PROMPTS_REPO`) still fall back to built-in prompts as before, and the returned error message remains credential-scrubbed. ([#575](https://github.com/vfarcic/dot-ai/issues/575))

### Other Changes

- Updated dependencies to clear known security advisories. Bumped `@opentelemetry/sdk-node` and `@opentelemetry/exporter-trace-otlp-http` to `0.219.0` (resolving the `@opentelemetry/core` and `protobufjs` advisories) and refreshed transitive packages (`form-data`, `hono`, `ws`, `vite`, `dompurify`, `js-yaml`) to patched versions. `npm audit` now reports no moderate-or-higher vulnerabilities. ([#648](https://github.com/vfarcic/dot-ai/issues/648))
- Pinned the transitive `dompurify` dependency to `^3.4.11` via an `overrides` entry to clear the moderate advisory GHSA-cmwh-pvxp-8882 (permanent `ALLOWED_ATTR` pollution via `setConfig()` bypassing the hook clone-guard; incomplete fix of the 3.4.7 patch). `npm audit` now reports no moderate-or-higher vulnerabilities. ([#655](https://github.com/vfarcic/dot-ai/issues/655))
- Pinned the transitive `undici` dependency to `^6.27.0` via an `overrides` entry to clear four newly-disclosed advisories: GHSA-p88m-4jfj-68fv (moderate, HTTP header injection via Set-Cookie percent-decoding), GHSA-vxpw-j846-p89q (high, WebSocket client DoS via fragment count bypass), GHSA-35p6-xmwp-9g52 (low, HTTP response queue poisoning via keep-alive socket reuse), and GHSA-g8m3-5g58-fq7m (low, Set-Cookie SameSite downgrade). `npm audit` now reports no moderate-or-higher vulnerabilities. ([#655](https://github.com/vfarcic/dot-ai/issues/655))


## [1.22.0] - 2026-06-13

### Features

- **Per-Request Path, Branch, and Credential for the Prompts Repo Override**

  The per-request prompts-repo override now carries a subdirectory, a branch, and a credential, so a secondary skills source no longer has to live at the repository root on `main` behind the server's single git token. Previously the override (`?repo=`) cloned only the repository root of the default branch using the server's `DOT_AI_GIT_TOKEN`, which left repositories that keep skills under a `skills/`-style subdirectory, on a non-default branch, or in a different authentication realm unusable as a source.

  `GET /api/v1/prompts` and `POST /api/v1/prompts/:name` now accept `?path=` and `?branch=` query parameters, and `POST /api/v1/prompts/refresh` accepts `path` and `branch` body fields, so the override can target a subdirectory on any branch. A new `X-Dot-AI-Git-Token` request header authenticates the override clone against its own host and takes precedence over the server's `DOT_AI_GIT_TOKEN` for that request only — letting you pull from a private repository in a separate auth realm without reconfiguring the server. The forwarded token is scoped to the source host (never forwarded across a redirect), never written to logs, error messages, the `source` field, or the cache key, and token-bearing requests are cloned in isolation so a private source is never served from or into the shared cache.

  All three additions are optional and additive: omit `path` for the repository root, omit `branch` for `main`, and omit the header to use the server's environment credential. A request that sends none of them behaves identically to before, so existing deployments see no change.

  See the [Prompts REST API reference](https://devopstoolkit.ai/docs/mcp/ai-engine/api/rest-api) and the [multi-source skills override guide](https://devopstoolkit.ai/docs/mcp/ai-engine/tools/prompts) for parameters, defaults, and precedence. ([#621](https://github.com/vfarcic/dot-ai/issues/621))


## [1.21.1] - 2026-06-12

### Bug Fixes

- The operate tool now extracts JSON from AI responses using a more robust parser, fixing intermittent `Operation failed: Invalid AI response format` errors that occurred when the model included explanatory text alongside the JSON object. ([#628](https://github.com/vfarcic/dot-ai/issues/628))
- GitHub Copilot provider configuration now rejects personal access tokens (`github_pat_*` and `ghp_*`) before making inference calls, because `api.githubcopilot.com` does not support PATs for this direct-token endpoint. Docs and Helm comments now list only `gho_*` and `ghu_*` tokens. ([#627](https://github.com/vfarcic/dot-ai/issues/627))


## [1.21.0] - 2026-06-06

### Features

- **Per-Request User Prompts Repository Override**

  The three prompts REST endpoints now accept an optional `repo` parameter that overrides `DOT_AI_USER_PROMPTS_REPO` for a single request, letting CLI consumers compose skills from multiple repositories without standing up multiple servers or aggregating into a single repo. Requests without `repo` behave identically to before — fully additive.

  `POST /api/v1/prompts/refresh` accepts `repo` in the JSON body; `GET /api/v1/prompts` and `POST /api/v1/prompts/:promptName` accept `?repo=<url>` as a query parameter. Every response now includes a `source` field that echoes the override URL (or the env-var-configured repo, or `"built-in"`), with embedded credentials scrubbed via `sanitizeUrlForLogging`. The value is stable across requests for the same repo so CLI consumers can use it as a per-source tag in skill frontmatter and wipe only their own slice on subsequent invocations. Invalid `repo` values (non-`http(s)` schemes, path traversal in `subPath`, invalid branches, non-string types) return `400 VALIDATION_ERROR` without disturbing the env-var-configured cache.

  MVP scope notes: the existing `DOT_AI_GIT_TOKEN` is reused for all override URLs (per-repo tokens deferred), and the loader keeps a single-slot cache (sequential requests across different repos re-clone — per-repo cache map deferred). Per-request `branch` and `path` defaults match the env-var defaults (`main` and repo root) and can be exposed additively later. MCP `prompts/list` and `prompts/get` are unchanged — composition is CLI-driven.

  See the [REST API reference](https://devopstoolkit.ai/docs/mcp/api/rest-api) for full request/response shapes, validation rules, and credential-scrubbing examples, and the [Prompts tool guide](https://devopstoolkit.ai/docs/mcp/tools/prompts) for the multi-source composition workflow. ([#581](https://github.com/vfarcic/dot-ai/issues/581))


## [1.20.0] - 2026-05-27

### Features

- **GitHub Copilot Provider**

  Use an existing GitHub Copilot subscription as the AI backend instead of paying for a separate per-token API (Anthropic, OpenAI, etc.). Previously, the only subscription-based option was the `host` provider, which required a compatible MCP client to delegate generation; the new `copilot` provider works standalone with just a token.

  Set `AI_PROVIDER=copilot` and supply a long-lived GitHub token via `GITHUB_COPILOT_TOKEN`. Supported token prefixes are `gho_` (OAuth, from `gh auth token`) and `ghu_` (GitHub App). Personal access tokens (`github_pat_` fine-grained PATs and classic `ghp_` PATs) are not supported by `api.githubcopilot.com`. The resolver also checks `GH_TOKEN` and `GITHUB_TOKEN` as fallbacks. The provider sends the token directly to the Copilot API with VS Code-style headers and retries once on 401. Default model is `claude-sonnet-4-6`, overridable via `AI_MODEL`.

  Helm support is included: `--set ai.provider=copilot --set secrets.copilot.token=$GITHUB_COPILOT_TOKEN`. Note that this is an unofficial integration that sends requests to `api.githubcopilot.com` with VS Code-style headers, mirroring the approach used by other third-party tools. It may break without notice if GitHub changes the API, and operators should review Copilot terms for their subscription tier before deploying.

  See the [Deployment Guide](https://devopstoolkit.ai/docs/mcp/ai-engine/setup/deployment) for the full Helm command and the unofficial-integration notice. ([#587](https://github.com/vfarcic/dot-ai/issues/587))

### Other Changes

- Followup to PR #572 (issue #464): add `MockLanguageModelV3`-based unit tests covering `VercelProvider.toolLoop`. Verifies the multi-step tool-call flow end to end: a single `tool-call` content part dispatches the executor with parsed input, two sequential tool calls produce ordered `toolCallsExecuted` entries with matching iteration counts, and an unknown tool name leaves the executor untouched while the loop still returns the final text. No production code changes. ([#464](https://github.com/vfarcic/dot-ai/issues/464))


## [1.19.1] - 2026-05-13

### Other Changes

- Followup to PR #493 (issue #464): add `MockLanguageModelV3`-based unit tests covering `VercelProvider.sendMessage` error paths. Verifies that rate-limit (429), auth (401), and generic network failures from the Vercel AI SDK are wrapped into a single `<provider> API error:` `Error` with the original error preserved on `cause`, so upstream telemetry, retry classification, and debug logs can still inspect the underlying failure. No production code changes. ([#464](https://github.com/vfarcic/dot-ai/issues/464))


## [1.19.0] - 2026-05-12

### Features

- Configurable retry budget for AI SDK calls. `embed`, `embedMany`, and `generateText` now pass an explicit `maxRetries` value resolved per operation type (`embeddings`, `chat`, `tool_loop`, `wrap_up`). Defaults match production needs (embeddings 4 for resilience, chat 2, tool-loop 2, wrap-up 1) and can be tuned via typed Helm values under `ai.retries.{default,embeddings,chat,toolLoop,wrapUp}`, which the chart templates into the underlying env vars (`DOT_AI_AI_MAX_RETRIES`, `DOT_AI_AI_MAX_RETRIES_EMBEDDINGS`, `DOT_AI_AI_MAX_RETRIES_CHAT`, `DOT_AI_AI_MAX_RETRIES_TOOL_LOOP`, `DOT_AI_AI_MAX_RETRIES_WRAP_UP`). Per-operation values take precedence over the global override; setting a value to `0` disables retries. ([#459](https://github.com/vfarcic/dot-ai/issues/459))

### Bug Fixes

- Upgrade `@opentelemetry/sdk-node` and `@opentelemetry/exporter-trace-otlp-http` from `^0.207.0` to `^0.217.0` to close GHSA-q7rr-3cgh-j5r3 (high severity, Prometheus exporter process crash via malformed HTTP request). Upgrade `mermaid` from `^10.9.5` to `^11.15.0` to close GHSA-87f9-hvmw-gh4p, GHSA-6m6c-36f7-fhxh, GHSA-ghcm-xqfw-q4vr, and GHSA-xcj9-5m2h-648r (4 moderate severity, CSS/HTML injection and infinite-loop DoS in Mermaid diagrams). All transitively-bumped `@opentelemetry/*` packages move in lockstep to `0.217.0` / `2.7.1`. The codebase only consumes `mermaid.parse()` and `mermaid.initialize()`, whose APIs are unchanged between v10 and v11. Unblocks `npm run audit` and the CI `Run dependency security audit` gate. ([#498](https://github.com/vfarcic/dot-ai/issues/498))
- Upgrade base images and `@types/node` from Node.js 22 to 24 (`Dockerfile`, `mock-server/Dockerfile`, `packages/agentic-tools/Dockerfile`, plus `node-version: '24.x'` in all GitHub Actions workflows so CI and prod images stay in lockstep). Upgrade `vitest` and `@vitest/ui` from `^3.2.4` to `^4.0.0`. Add a `protobufjs: ^8.2.0` override to close 7 transitive security advisories pulled in via `@opentelemetry/otlp-transformer` and `@grpc/proto-loader`: GHSA-q6x5-8v7m-xcrf (moderate, overlong UTF-8 decoding), GHSA-2pr8-phx7-x9h3 (moderate, DoS from crafted field names), GHSA-66ff-xgx4-vchm (high, code injection through bytes field defaults), GHSA-fx83-v9x8-x52w (moderate, prototype injection in generated constructors), GHSA-75px-5xx7-5xc7 (high, code generation gadget after prototype pollution), GHSA-jvwf-75h9-cwgg (high, process-wide DoS through unsafe option paths), GHSA-685m-2w69-288q (high, DoS through unbounded protobuf recursion). Removes pre-existing SHA digest pins from `mock-server/Dockerfile` and `packages/agentic-tools/Dockerfile`, consistent with the multi-arch policy enforced in `renovate.json`. Unblocks the CI `Run dependency security audit` gate on `main`. ([#565](https://github.com/vfarcic/dot-ai/issues/565))


## [1.18.1] - 2026-05-10

### Bug Fixes

- Override transitive `fast-uri` to `>= 3.1.2` to close two high-severity security advisories surfaced by the dependency audit step in CI: `GHSA-q3j6-qgpj-74h6` (path traversal via percent-encoded dot segments, fixed in `>= 3.1.1`) and `GHSA-v39h-62p7-jpjc` (host confusion via percent-encoded authority delimiters, fixed in `>= 3.1.2`). The vulnerable version was pulled in via `@modelcontextprotocol/sdk@1.27.1 -> ajv@8.18.0 -> fast-uri@3.1.0`. ([#495](https://github.com/vfarcic/dot-ai/issues/495))

### Other Changes

- **Mock-model unit tests for the Vercel AI provider**

  Adds a `MockLanguageModelV3`-based test helper and the first happy-path
  unit tests for `VercelProvider.sendMessage`. Provider response mapping and
  prompt forwarding can now be exercised without API keys, network calls,
  or live integration fixtures, complementing the existing per-provider
  integration suite. ([#464](https://github.com/vfarcic/dot-ai/issues/464))
- Replace manual `Promise.all + embed()` fan-out in `VercelEmbeddingProvider.generateEmbeddings` with a single `embedMany` call from the Vercel AI SDK. The SDK now handles batching, parallelism, and chunking internally; existing OpenTelemetry tracing, circuit breaker, and Google `providerOptions` (outputDimensionality, taskType) are preserved. Adds `MockEmbeddingModelV3`-based unit tests covering the batching path. (#453) ([#453](https://github.com/vfarcic/dot-ai/issues/453))


## [1.18.0] - 2026-05-08

### Features

- **New `/prd-full` Prompt — Autonomous PRD Execution Through PR**

  A new shared prompt, `/prd-full`, runs an entire PRD lifecycle without prompting for confirmation between steps and stops once a pull request has been created. Composes the existing `/prd-start`, `/prd-next`, `/prd-update-progress`, and `/prd-done` prompts with a global "do not pause" rule and a hard stop after PR creation, so the user can review the result before merging.

  Required arguments: `prdNumber` (the PRD to implement) and `mode` (`branch` or `worktree`, pre-answering the isolation choice that `/prd-start` would otherwise ask).


## [1.17.0] - 2026-05-08

### Features

- **Refreshed Pinned AI Model Versions**

  Two provider pins have been upgraded to their latest stable versions:

  - **Anthropic Opus**: `claude-opus-4-6` → `claude-opus-4-7` (released April 16, 2026). Activated when `AI_PROVIDER=anthropic_opus`.
  - **Alibaba Qwen**: `qwen3.5-plus` → `qwen3.6-plus`. Activated when `AI_PROVIDER=alibaba`.

  No configuration changes are required — the same `ANTHROPIC_API_KEY` and `ALIBABA_API_KEY` environment variables continue to work. Users can override the model with `AI_MODEL` if needed.

  The remaining provider pins (`openai`, `custom`, `google`, `google_flash`, `kimi`, `xai`) were evaluated against newer candidate versions but held at their current pins after baseline-vs-new integration testing. See PRD #480 for per-provider rationale and follow-up items. Stale model references in `docs/ai-engine/setup/deployment.md` (OpenRouter example), `src/core/ai-provider.interface.ts` (JSDoc examples), and `src/core/tracing/ai-tracing.ts` (comment examples) have also been refreshed to current pins.

  ([#480](https://github.com/vfarcic/dot-ai/issues/480))


## [1.16.3] - 2026-04-29

### Bug Fixes

- **Answer validator now accepts empty string when it's an explicit `select` option**

  When the recommend tool generated a required `select` question whose `options` list explicitly included `""` (e.g., `["", "soft", "hard"]` to mean "no anti-affinity"), the answer validator rejected the empty string with a "required" error even though the question itself listed it as a valid choice. The validator now treats `""` as a valid answer for required `select` questions whenever it appears in the question's `options` array. ([#474](https://github.com/vfarcic/dot-ai/issues/474))
- **Custom AI provider base URL now works through the Helm chart (#474)**

  Two fixes so a custom OpenAI-compatible LLM endpoint can be configured end-to-end via Helm:

  - `AI_PROVIDER=custom` is now a first-class provider — `PROVIDER_ENV_KEYS` maps it to `CUSTOM_LLM_API_KEY`, so the MCP server no longer falls back to `NoOpProvider` when `ai.provider: custom` is set.
  - The Helm chart now omits the `AI_PROVIDER` env var when `ai.provider` is empty, restoring the auto-detect path that selects the `custom` provider whenever `customEndpoint.enabled: true` is configured.

  The default (`ai.provider: anthropic`) is unchanged. Users with a custom endpoint can pick whichever style they prefer: explicit (`ai.provider: custom`) or auto-detect (`ai.provider: ""`).

  ([#474](https://github.com/vfarcic/dot-ai/issues/474))

### Other Changes

- **Integration tests now create draft PRs to skip automated reviews**

  The remediate tool's GitOps test path creates real PRs against `vfarcic/dot-ai` to verify the end-to-end flow. These transient PRs were briefly triggering CodeRabbit reviews. The PR creation in `handleGitCreatePr` now honors a `DOT_AI_GIT_CREATE_DRAFT_PRS=true` env var (set only on the integration test pod) to create those PRs as drafts, which CodeRabbit skips by configuration. Production behavior is unchanged. ([#474](https://github.com/vfarcic/dot-ai/issues/474))


## [1.16.2] - 2026-04-26

### Bug Fixes

- **Resolve npm audit advisories (#468)**

  Updated transitive dependencies via `npm audit fix` (hono, dompurify, lodash-es, postcss, protobufjs, vite, and others) and bumped direct `uuid` from 13 to 14 to address GHSA-w5hq-g745-h8pq. Added an `.nsprc` exception for the same advisory via the `mermaid > uuid` transitive path, which has no upstream fix yet; the vulnerable code path (passing a `buf` argument to `uuidv5`) is not used in this codebase. ([#468](https://github.com/vfarcic/dot-ai/issues/468))


## [1.16.1] - 2026-04-14

No significant changes.


## [1.16.0] - 2026-04-13

### Features

- **Client-Driven OAuth Token Expiry**

  OAuth access tokens now support client-configurable expiry times, reducing authentication friction while maintaining security. Previously, all OAuth tokens expired after 1 hour, forcing users to re-authenticate multiple times per day.

  Clients can now request custom token lifetimes by sending a `requested_expiry` parameter during OAuth token exchange. The CLI uses this to request 30-day tokens by default, reducing re-authentication from daily to monthly for typical workflows. The MCP server validates requests and enforces a configurable maximum limit (90 days by default) to prevent abuse. Web UI and MCP clients that don't specify custom expiry receive the default 1-day tokens, balancing convenience with security for interactive sessions.

  Configure default and maximum token expiry using environment variables: `OAUTH_DEFAULT_TOKEN_TTL_SECONDS` (default: 86400 / 1 day) and `OAUTH_MAX_TOKEN_TTL_SECONDS` (default: 7776000 / 90 days). The server transparently honors client requests within these limits, with invalid or excessive values falling back to the default expiry. ([#380](https://github.com/vfarcic/dot-ai/issues/380))


## [1.15.2] - 2026-04-08

### Bug Fixes

- **Anthropic Bearer Auth for Corporate Proxies**

  Corporate proxies fronting the Anthropic API that require `Authorization: Bearer` authentication now work correctly. Previously, the Anthropic SDK always sent credentials via the `x-api-key` header, causing `Unauthorized` errors when the proxy expected Bearer auth.

  Including an `Authorization` header in `CUSTOM_LLM_HEADERS` (e.g., `'{"Authorization": "Bearer your-proxy-token"}'`) now automatically switches the Anthropic SDK to Bearer token mode. The token value from the header is used directly, and `x-api-key` is no longer sent. Other providers (OpenAI, Google, xAI) are unaffected as they already use Bearer auth by default.

  Also removed the obsolete `anthropic-beta: context-1m-2025-08-07` header, which is no longer needed as 1M context is native to Claude Opus 4.6 and Sonnet 4.6.

  See the [Deployment Guide](https://devopstoolkit.ai/docs/mcp/setup/deployment) for configuration details.


## [1.15.1] - 2026-04-02

No significant changes.


## [1.15.0] - 2026-04-01

### Features

- **MCP Client Outbound Authentication**

  MCP server connections now support authentication via three mechanisms:

  - **Static token (`authProvider`)**: Bearer tokens from K8s Secrets, passed to the MCP SDK's native `authProvider` interface. Use for MCP-spec-compliant servers requiring JWT or API key auth.
  - **Custom headers (`requestInit.headers`)**: JSON-encoded HTTP headers from K8s Secrets, passed via `requestInit`. Use for non-spec servers requiring custom auth headers.
  - **OAuth client_credentials (`authProvider`)**: OAuth 2.0 client_credentials grant for server-to-server auth. Uses the MCP SDK's `OAuthClientProvider` interface with RFC 9728 discovery. Client ID configured in Helm values; client secret stored in K8s Secrets. Supports optional scope configuration.

  Authentication is configured per MCP server in the Helm chart's `mcpServers` values. Credentials are always stored in K8s Secrets and injected as environment variables — never in ConfigMaps or Helm values.

  No auth config = no auth = current behavior unchanged (backward compatible).

  ([#414](https://github.com/vfarcic/dot-ai/issues/414))


## [1.14.1] - 2026-03-30

### Bug Fixes

- **AI provider errors no longer masked by JSON parse failures**

  When an AI provider call fails (e.g., proxy authentication error, network timeout), the actual error message is now surfaced to the user. Previously, the error string was passed directly to `JSON.parse()`, producing a confusing `SyntaxError: Unexpected token 'E', "Error duri"... is not valid JSON` that hid the real cause. This affected the query, remediate, impact-analysis tools, and the REST API visualization endpoint. ([#447](https://github.com/vfarcic/dot-ai/issues/447))


## [1.14.0] - 2026-03-29

### Features

- **Session List API and SSE Streaming for Remediation Events**

  External consumers such as TUI dashboards and controllers can now discover and monitor remediation sessions in real-time without knowing session IDs upfront.

  The new `GET /api/v1/sessions` endpoint lists remediation sessions with status filtering (`?status=analysis_complete`) and pagination (`?limit=10&offset=0`). Responses contain summary metadata only (sessionId, status, issue, mode, timestamps) to keep payloads lean. The new `GET /api/v1/events/remediations` endpoint provides a Server-Sent Events (SSE) stream that delivers `session-created` and `session-updated` events as remediations progress through their lifecycle — from investigation through analysis completion or execution. A 30-second heartbeat keeps connections alive through proxies, and client disconnections are handled with proper listener cleanup.

  The underlying session event bus is generic and tool-agnostic, using a `SessionEventBus` interface with an in-memory implementation. Each event carries a `toolName` field, so other tools (query, recommend, operate) can adopt real-time streaming with zero infrastructure changes. ([#425](https://github.com/vfarcic/dot-ai/issues/425))
- **Custom Headers and Base URL Support for All AI Providers**

  Enterprise users accessing AI providers through custom gateways or proxy deployments can now pass arbitrary HTTP headers and use custom base URLs without losing provider-specific features.

  The `CUSTOM_LLM_HEADERS` environment variable accepts a JSON string of key-value pairs that are merged with provider-specific defaults (such as the Anthropic beta header), with custom headers taking precedence. Setting `CUSTOM_LLM_BASE_URL` with an explicit `AI_PROVIDER` (e.g., `anthropic`) now preserves the native provider SDK instead of forcing OpenAI-compatible mode — so Anthropic-specific features like cache control and extended context remain available through a corporate proxy. Existing custom endpoint configurations and OpenRouter auto-detection continue to work without changes.

  Helm chart users can configure custom headers via `ai.customEndpoint.headers` in `values.yaml`, which maps to the `CUSTOM_LLM_HEADERS` environment variable in the deployment.

  See the [Custom Endpoint Configuration Guide](https://devopstoolkit.ai/docs/mcp/ai-engine/setup/deployment) for setup details and examples. ([#443](https://github.com/vfarcic/dot-ai/issues/443))


## [1.13.0] - 2026-03-27

### Features

- **GitOps Remediation via Pull Requests**

  The remediate tool now automatically creates GitHub pull requests for GitOps-managed resources instead of running kubectl commands directly. When investigation detects that a resource is managed by Argo CD or Flux, confirming execution creates a PR with the corrected manifests — no additional user choice needed.

  The system clones the source repository during investigation, identifies the files that need changing, and constructs the corrected content. On execution, it creates a branch, commits the fixes, pushes, and opens a PR via the GitHub API. The response includes the PR URL, number, branch name, and list of changed files. Non-GitHub remotes receive a partial success: the branch is pushed with instructions to create a PR/MR manually.

  Non-GitOps resources continue to use kubectl execution as before. The routing is automatic based on investigation context — GitOps-managed resources get PRs, everything else gets kubectl.

  Requires a GitHub token with PR creation permissions configured via `DOT_AI_GIT_TOKEN` or GitHub App credentials. ([#408](https://github.com/vfarcic/dot-ai/issues/408))


## [1.12.0] - 2026-03-21

### Features

- **MCP Server Integration**

  Connect dot-ai to external MCP servers running in the cluster, extending remediate, operate, and query tools with capabilities from the MCP ecosystem. Previously, these tools relied solely on kubectl-based investigation, limiting diagnostics for issues requiring historical metrics, performance data, distributed traces, or alert history.

  The `remediate`, `operate`, and `query` tools now automatically discover and use tools from connected MCP servers alongside kubectl tools. The `attachTo` mechanism controls which MCP servers provide tools to which dot-ai tools — for example, attaching a Prometheus MCP server to `remediate` lets the AI correlate kubectl events with actual metric data when diagnosing issues like OOMKills. Tools from MCP servers are namespaced as `{server}__{tool}` to prevent collisions. The `version` tool reports connected MCP servers, their endpoints, attached operations, and discovered tools.

  Configure MCP servers in the Helm `mcpServers` section with an endpoint and `attachTo` list. dot-ai connects to configured servers at startup and fails fast with a clear error if any are unreachable. When no MCP servers are configured, all tools continue to work with kubectl only — no changes to existing behavior.

  See the [Deployment Guide](https://devopstoolkit.ai/docs/mcp/ai-engine/setup/deployment) for MCP server configuration details and examples. ([#358](https://github.com/vfarcic/dot-ai/issues/358))
- **Alibaba Qwen 3.5 Plus Provider**

  Added Alibaba's Qwen 3.5 Plus as a new AI provider. Set `AI_PROVIDER=alibaba` with your `ALIBABA_API_KEY` to use Qwen 3.5 Plus, which offers a 262K token context window, 201-language support, and parallel tool calling via a Mixture-of-Experts architecture (397B total, 17B active parameters).

  The integration uses the official `@ai-sdk/alibaba` Vercel AI SDK package. API keys are obtained from [Alibaba Cloud Model Studio](https://www.alibabacloud.com/help/en/model-studio/). See the [Deployment Guide](https://devopstoolkit.ai/docs/mcp/ai-engine/setup/deployment) for provider configuration details. ([#382](https://github.com/vfarcic/dot-ai/issues/382))
- **Dependency & Impact Analysis**

  New `impact_analysis` tool maps resource dependencies and blast radius before operations, preventing cascading failures from destructive changes like deleting PVCs, upgrading CRDs, or scaling deployments.

  The tool accepts free-text input — kubectl commands, YAML manifests, GitOps file changes, or plain-English descriptions of planned operations. It uses AI reasoning combined with runtime cluster inspection to discover dependency chains, following ownerReferences, resource specs, labels, annotations, and events. For GitOps workflows, it clones repositories and reads actual manifests to verify changes rather than relying on descriptions alone. Each discovered dependency includes a confidence level: **definite** (confirmed from cluster data), **likely** (based on AI knowledge of the ecosystem), or **uncertain** (insufficient information available).

  The `operate`, `remediate`, and `query` tools now return `agentInstructions` suggesting users run `impact_analysis` before executing destructive operations. This keeps existing tool response times unchanged while making impact analysis opt-in. The `query` tool also handles natural-language dependency questions like "what depends on this database?" by routing them through impact analysis.

  See the [Impact Analysis Guide](https://devopstoolkit.ai/docs/ai-engine/tools/impact-analysis) for usage examples and integration details. ([#405](https://github.com/vfarcic/dot-ai/issues/405))


## [1.11.0] - 2026-03-17

### Features

- **GitOps-Aware Remediation**

  The `remediate` tool now detects when Kubernetes resources are managed by GitOps controllers (Argo CD and Flux) and provides Git-based remediation instead of kubectl commands that would be reverted on the next sync.

  When a problematic resource is managed by an Argo CD Application or Flux Kustomization/HelmRelease, remediate automatically identifies the source repository, clones it, locates the relevant manifest files, and suggests specific file-level changes with the exact repo, path, and content to fix. For non-GitOps resources, behavior is unchanged — standard kubectl-based remediation continues as before.

  Three new internal agentic-loop tools (`git_clone`, `fs_list`, `fs_read`) enable the AI investigation loop to explore Git repositories during analysis. These tools are scoped to a temporary directory with path traversal protection and automatic TTL-based cleanup, ensuring secure and isolated repo inspection.

  See the [Remediate Guide](https://devopstoolkit.ai/docs/mcp/ai-engine/tools/remediate) for GitOps-aware remediation examples and details. ([#407](https://github.com/vfarcic/dot-ai/issues/407))


## [1.10.2] - 2026-03-13

### Other Changes

- **Proxy-Compatible Authentication Header**

  The REST API now supports `X-Dot-AI-Authorization` as a fallback authentication header. When accessing the API through the Kubernetes API server proxy (e.g., from Headlamp or other dashboard plugins), the standard `Authorization` header is overwritten with a Kubernetes bearer token. Clients can now send their dot-ai token via `X-Dot-AI-Authorization: Bearer <token>` to bypass this limitation.

  The fallback header is checked first; if absent, the standard `Authorization` header is used as before. Existing clients require no changes.


## [1.10.1] - 2026-03-13

### Bug Fixes

- **Dex Readiness Probe Timeout**

  Fixed intermittent Dex unhealthy events caused by an overly tight readiness probe timeout. The `/healthz/ready` endpoint queries the Kubernetes API server (CRD storage), which can exceed the previous 1-second timeout under normal cluster load. The default readiness probe now uses `timeoutSeconds: 5` and `failureThreshold: 5`, preventing false-positive unhealthy events during routine operations.


## [1.10.0] - 2026-03-13

### Features

- **GitOps Push-to-Git for Recommend Workflow**

  The recommend tool now supports pushing generated manifests directly to a Git repository for GitOps workflows. After generating manifests, agents can use the new `pushToGit` stage to clone a target repository, write manifests to a specified path, and push — eliminating the manual copy-paste step for users running Argo CD, Flux, or similar GitOps controllers.

  The `generateManifests` response now includes `nextActions` offering both `pushToGit` (for GitOps) and `deployManifests` (for direct cluster apply), letting agents guide users to the right deployment path. The push response includes a file preview with sizes and line counts, the commit SHA, and a reminder that the GitOps controller will sync automatically. GitOps push is currently supported for raw YAML and Kustomize manifests; Helm chart support (generating Argo CD Application or Flux HelmRelease CRs) is planned for a future release.

  Authentication is configured via `DOT_AI_GIT_TOKEN` environment variable (PAT) or GitHub App credentials. See the Helm chart's `extraEnv` section for configuration examples.

  See the [Recommend Tool Guide](https://devopstoolkit.ai/docs/mcp/ai-engine/tools/recommend) for usage details and GitOps examples. ([#395](https://github.com/vfarcic/dot-ai/issues/395))


## [1.9.1] - 2026-03-11

### Bug Fixes

- **Admin Role Missing User Management Permission**

  The built-in `dotai-admin` ClusterRole now grants the `apply` verb on the `users` resource. Previously, admins could view users but not create, update, or delete them, which required a custom ClusterRole as a workaround. Upgrading the Helm chart automatically fixes this for all existing `dotai-admin` bindings.


## [1.9.0] - 2026-03-11

### Features

- **User Management Visibility in Tool Discovery**

  The `GET /api/v1/tools` endpoint now includes a virtual `users` entry when the authenticated user has `manageUsers` RBAC permission on the `users` resource. This enables Web UI clients to show or hide user management features based on the user's authorization level, without requiring a separate permissions endpoint.

  Token users and RBAC-disabled deployments see `users` in discovery automatically. OAuth users only see it when granted the appropriate ClusterRoleBinding (e.g., `dotai-admin`). ([#392](https://github.com/vfarcic/dot-ai/issues/392))


## [1.8.1] - 2026-03-11

### Features

- **Kimi K2.5 Model Support**

  The Kimi AI provider now uses Kimi K2.5, Moonshot AI's latest model with 1T parameters (32B active) in a Mixture-of-Experts architecture and a 256K token context window. K2.5 brings improved coding benchmarks (76.8% SWE-Bench Verified, 85.0% LiveCodeBench v6), native multimodality, and agent swarm support for up to 100 specialized agents with 1,500 simultaneous tool calls.

  K2.5 has thinking mode enabled by default, so the separate `kimi_thinking` provider has been removed — set `AI_PROVIDER=kimi` to use thinking mode directly. The Vercel AI SDK has been upgraded to v6 with `@ai-sdk/openai-compatible`, which resolves previous issues with multi-turn tool calling by properly preserving `reasoning_content` in conversation history.

  The same `MOONSHOT_API_KEY` environment variable and API endpoint continue to work. If you were using `AI_PROVIDER=kimi_thinking`, switch to `AI_PROVIDER=kimi` — the separate thinking provider has been removed since K2.5 includes thinking by default. See the [Deployment Guide](https://devopstoolkit.ai/docs/mcp/setup/deployment) for provider configuration details. ([#353](https://github.com/vfarcic/dot-ai/issues/353))
- **OpenAI GPT-5.4 Model Update**

  The default OpenAI model is now GPT-5.4, replacing gpt-5.1-codex. GPT-5.4 is OpenAI's most capable general-purpose model, absorbing the Codex coding capabilities into the main model line with 33% fewer factual errors, more token-efficient reasoning, and a 1M+ token context window (1,050,000 tokens).

  No configuration changes are required — the same `OPENAI_API_KEY` environment variable and API endpoint continue to work. Both the `openai` and `custom` provider entries now default to `gpt-5.4`. Users can override the model with the `AI_MODEL` environment variable if needed.

  See the [Deployment Guide](https://devopstoolkit.ai/docs/ai-engine/setup/deployment) for the full list of supported models. ([#369](https://github.com/vfarcic/dot-ai/issues/369))
- **Kubernetes RBAC Enforcement**

  dot-ai now enforces tool-level authorization for OAuth-authenticated users using Kubernetes RBAC via SubjectAccessReview. Admins control who can use which tools by creating standard Kubernetes RoleBindings against pre-built ClusterRoles shipped in the Helm chart.

  **Three pre-built ClusterRoles:**
  - `dotai-viewer` — read-only access to all tools (query, plan, recommend without apply)
  - `dotai-operator` — full access including mutations (deploy, remediate, manage org data/knowledge)
  - `dotai-admin` — operator access plus user management

  **Two-verb permission model:**
  - `execute` — use any tool for reading, planning, querying (non-mutating)
  - `apply` — perform mutations (deploy manifests, execute remediations, create/delete org data and knowledge)

  **Key behaviors:**
  - OAuth users without RoleBindings are denied all tool access (default deny)
  - Static token users bypass RBAC entirely (backward-compatible)
  - RBAC-filtered tool discovery — `GET /api/v1/tools` returns only authorized tools; MCP sessions only register authorized tools
  - Multi-phase tools (recommend, operate, remediate) allow read phases with `execute` but require `apply` for mutations
  - All authorization decisions (allowed and denied) are audit-logged with user identity, tool, namespace, and timestamp

  **Setup:** Enable RBAC enforcement via Helm value `rbac.enforcement.enabled: true` (disabled by default). Create ClusterRoleBindings to grant users or groups access. See the [Authorization Guide](https://devopstoolkit.ai/docs/ai-engine/setup/authorization) for configuration details.

  ([#392](https://github.com/vfarcic/dot-ai/issues/392))


## [1.7.0] - 2026-03-06

### Bug Fixes

- **Fix user prompts loading from public git repositories**

  User prompts from public git repositories now load correctly without requiring authentication. Previously, the shared `cloneRepo` function always required a PAT or GitHub App credentials, causing public repos configured via `DOT_AI_USER_PROMPTS_REPO` to fail with "No authentication method configured". The clone and pull functions now fall back to unauthenticated access when no credentials are set.

### Breaking Changes

- **Externalize Dex credentials to a user-managed Secret**

  Dex OAuth credentials (`DEX_CLIENT_SECRET`, `DOT_AI_JWT_SECRET`) are no longer auto-generated by the Helm chart. Instead, users must create a Kubernetes Secret before installing and reference it via `dex.existingSecret`. The admin password bcrypt hash is provided via `dex.adminPasswordHash`. This eliminates the `lookup`-based credential generation that caused "invalid client_secret" errors when deploying via ArgoCD or any tool that uses `helm template`.

  **Migration**: Create the secret, set `dex.existingSecret` and `dex.adminPasswordHash` in your values, and add the secret to `dex.envFrom`. See the [Identity Provider Connectors](https://devopstoolkit.ai/docs/ai-engine/setup/connectors) guide for full instructions.


## [1.6.7] - 2026-03-06

### Bug Fixes

- **Preserve dex-credentials secret across Helm upgrades**

  Added `helm.sh/resource-policy: keep` to the `dex-credentials` secret so Helm preserves it across upgrades. Previously, each upgrade deleted and recreated the secret, but the Dex pod kept stale environment variables in memory — causing "invalid client_secret" errors until the pod was manually restarted.


## [1.6.6] - 2026-03-06

### Documentation

- **Update connector docs with dex-credentials requirement**

  Identity Provider Connectors documentation now shows `dex-credentials` in all `envFrom` examples. When overriding `dex.envFrom` to add connector secrets (e.g., Google OAuth), `dex-credentials` must be included in the list — otherwise OAuth authentication fails because Dex cannot read the client secret environment variable. ([#380](https://github.com/vfarcic/dot-ai/issues/380))


## [1.6.5] - 2026-03-06

### Bug Fixes

- **Fix OAuth login failure after Helm upgrades**

  Helm upgrades no longer break OAuth authentication. Previously, the Dex OIDC config embedded the client secret directly, and the Dex pod didn't restart on upgrades — causing a credential mismatch that produced "invalid client_secret" errors. The chart now uses Dex's `secretEnv` feature to inject the client secret via environment variable (`DEX_CLIENT_SECRET`), keeping the config content stable across upgrades. A dedicated `dex-credentials` secret and `envFrom` injection ensure Dex always reads the correct credentials at runtime without requiring pod restarts. ([#380](https://github.com/vfarcic/dot-ai/issues/380))
- **Fix agentic-tools arm64 Docker image build failure**

  The agentic-tools plugin Docker image now builds reliably for both amd64 and arm64 architectures. Previously, `npm ci` ran inside the Docker build under QEMU arm64 emulation, which could hang or crash with "Illegal instruction". The build now runs `npm ci` and TypeScript compilation on the native CI runner, then copies the pre-built artifacts into the Docker image. All agentic-tools dependencies are pure JavaScript, so the pre-built output works on both architectures.


## [1.6.4] - 2026-03-06

### Bug Fixes

- **Fix OAuth login failure after Helm upgrades**

  Helm upgrades no longer break OAuth authentication. Previously, the Dex OIDC config embedded the client secret directly, and the Dex pod didn't restart on upgrades — causing a credential mismatch that produced "invalid client_secret" errors. The chart now uses Dex's `secretEnv` feature to inject the client secret via environment variable (`DEX_CLIENT_SECRET`), keeping the config content stable across upgrades. A dedicated `dex-credentials` secret and `envFrom` injection ensure Dex always reads the correct credentials at runtime without requiring pod restarts. ([#380](https://github.com/vfarcic/dot-ai/issues/380))


## [1.6.3] - 2026-03-05

No significant changes.


## [1.6.2] - 2026-03-05

### Bug Fixes

- **Resource Status Fetch Concurrency Fix**

  The REST API's resource list endpoint now fetches live status in batches of 5 instead of all at once. Previously, requesting `includeStatus=true` for a list of N resources fired N concurrent `kubectl` calls simultaneously via the agentic-tools plugin, overwhelming the pod's CPU and causing liveness probe failures and repeated restarts. Status data now arrives incrementally while keeping the pod stable under load.


## [1.6.1] - 2026-03-05

### Bug Fixes

- **Fix: Dex Disabled by Default (Issue #396)**

  Fixes a crash when upgrading from v1.5.0 to v1.6.0 with `ingress.tls.enabled: false`. The MCP SDK requires HTTPS for OAuth issuer URLs (per RFC 8414), causing `Error: Issuer URL must be HTTPS` when the chart derived `http://` URLs for setups where TLS terminates at a reverse proxy or load balancer.

  **Breaking change**: `dex.enabled` now defaults to `false` (was `true` in v1.6.0). OAuth authentication is opt-in — set `dex.enabled: true` when HTTPS is configured. Static token authentication (`DOT_AI_AUTH_TOKEN`) remains the default and works without HTTPS.

  For setups with TLS termination at a reverse proxy, set `externalUrl` and `dex.externalUrl` explicitly. See the updated [TLS Configuration](https://devopstoolkit.ai/docs/mcp/setup/deployment#tls-configuration) docs. ([#396](https://github.com/vfarcic/dot-ai/issues/396))


## [1.6.0] - 2026-03-04

### Features

- **MCP OAuth Authentication & User Identity**

  Adds enterprise-ready authentication with individual user identity tracking. Previously, all users shared a single static token (`DOT_AI_AUTH_TOKEN`) with no way to identify who performed operations, control individual access, or revoke specific users.

  dot-ai now implements OAuth endpoints per the [MCP Authorization spec](https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization), enabling browser-based login through Dex as the default OIDC provider. MCP clients (Claude Code, ChatGPT, Windsurf, VS Code Copilot) complete the full OAuth flow — discovery, dynamic client registration, PKCE authorization, and token exchange — without requiring any specific gateway or ingress. Each authenticated user gets a `UserIdentity` (userId, email, groups) extracted from the OAuth token, providing the foundation for audit trails and future RBAC enforcement. User management endpoints (`POST/GET/DELETE /api/v1/users`) allow creating, listing, and removing Dex static users via the Dex gRPC API with immediate effect — no pod restarts or Secret editing needed.

  Static token authentication (`DOT_AI_AUTH_TOKEN`) remains as a permanent alternative for CI/CD pipelines, REST API consumers, and MCP clients without OAuth support. Both modes coexist via dual-mode middleware — JWT validation first, static token fallback. Dex ships as a Helm subchart with auto-generated admin credentials on `helm install`; for production, admins configure Dex connectors for their IdP (Google, GitHub, LDAP, SAML). A branded Dex login page provides a consistent dot-ai experience.

  See the [Authentication Overview](https://devopstoolkit.ai/docs/mcp/setup/authentication), [Connector Configuration](https://devopstoolkit.ai/docs/mcp/setup/connectors), and [MCP Client Setup](https://devopstoolkit.ai/docs/mcp/) for details. ([#380](https://github.com/vfarcic/dot-ai/issues/380))


## [1.5.0] - 2026-03-02

### Features

- **Folder-Based Skill Loading**

  User-defined prompts repositories now support folder-based skills alongside flat `.md` files. Previously, skills requiring supporting files (shell scripts, manifests, templates) could only be distributed via git submodules, creating a disconnected distribution mechanism.

  A directory containing a `SKILL.md` file is automatically discovered as a skill folder. The `SKILL.md` content becomes the prompt text, and all supporting files in the directory are base64-encoded and included in the REST API response via a new `files[]` field. Skill folders without supporting files (only `SKILL.md`) behave identically to flat `.md` prompts and are available through both MCP and REST. Skill folders with supporting files are excluded from MCP `prompts/list` and `prompts/get` entirely, since MCP clients cannot deliver the files needed for the skill to function.

  Individual supporting files are limited to 5 MB before encoding. The skill name defaults to the directory name but can be overridden via frontmatter in `SKILL.md`. No new API endpoints are needed — the existing `POST /api/v1/prompts/:name` response includes the optional `files` field, maintaining full backward compatibility. ([#387](https://github.com/vfarcic/dot-ai/issues/387))


## [1.4.0] - 2026-03-01

### Features

- **On-Demand Prompts Cache Refresh**

  Force-refresh the prompts cache without restarting the pod or waiting for TTL expiry. Previously, when prompts were updated in a git repository configured via `DOT_AI_USER_PROMPTS_REPO`, users had to wait for the cache TTL to expire or restart the pod to pick up changes.

  The new `POST /api/v1/prompts/refresh` endpoint triggers an immediate git pull and reloads all prompts into the cache. The response includes the count of loaded prompts and source information. The endpoint appears in the OpenAPI spec, so the CLI automatically discovers it as `dot-ai prompts refresh` with no CLI changes required. This makes it easy to wire into git webhooks or call via `curl` during prompt development iterations.

  If no user prompts repository is configured, the endpoint succeeds gracefully and reports `source: "built-in"` in the response. ([#386](https://github.com/vfarcic/dot-ai/issues/386))


## [1.3.0] - 2026-02-26

### Features

- **Helm Day-2 Operations**

  The `operate` and `remediate` tools now understand Helm releases, closing the gap between intelligent Helm installation and ongoing management. Previously, after installing third-party applications via the `recommend` tool, users had to drop to manual `helm` CLI commands for upgrades, rollbacks, and troubleshooting.

  The `operate` tool detects when a target application is a Helm release and handles upgrades (with version selection and `--reuse-values` for safe value preservation), rollbacks to specific revisions, uninstalls with CRD warnings, and value modifications — all through the same intent-driven workflow used for other Kubernetes operations. Dry-run validation runs before any change is applied. The `remediate` tool now investigates Helm-specific issues during root cause analysis: stuck `pending-upgrade` states, failed hooks, revision conflicts, and other Helm release problems. It queries release status, history, and values to suggest targeted remediation such as rolling back to the last healthy revision.

  Four new investigation tools (`helm_list`, `helm_status`, `helm_history`, `helm_get_values`) and a `helm_rollback` operation tool are available to the AI agent during analysis. The existing `helm_install` tool now supports Day-2 upgrades with `--reuse-values` enabled by default, and a new `helm_install_dryrun` variant enables safe validation during the analysis phase.

  See the [Operate Tool Guide](https://devopstoolkit.ai/docs/mcp/ai-engine/tools/operate) and [Remediate Tool Guide](https://devopstoolkit.ai/docs/mcp/ai-engine/tools/remediate) for details. ([#251](https://github.com/vfarcic/dot-ai/issues/251))
- **Local Embedding Service**

  Optional in-cluster embedding service that provides zero-config semantic search without external API keys. Previously, semantic search (patterns, policies, capabilities, knowledge base) required configuring an OpenAI, Google, or Amazon Bedrock API key for embeddings — adding setup friction for new users, blocking air-gapped deployments, and incurring per-token costs.

  Setting `localEmbeddings.enabled: true` in Helm values deploys a [HuggingFace Text Embeddings Inference (TEI)](https://github.com/huggingface/text-embeddings-inference) service alongside dot-ai. The service uses the `all-MiniLM-L6-v2` model (384 dimensions, ~256 MB RAM, no GPU required) and exposes an OpenAI-compatible API that dot-ai connects to automatically. Existing users with cloud embedding API keys configured see no behavior change — their setup continues working as before.

  A new REST API endpoint (`POST /api/v1/embeddings/migrate`) handles switching between embedding providers by re-embedding all stored data. It migrates individual collections or all collections at once, skips collections that already match the target dimensions, and reports per-collection progress. The endpoint is also available via the auto-generated CLI (`dot-ai embeddings migrate`).

  CI tests now run with local embeddings on amd64 GitHub Actions runners, removing the `OPENAI_API_KEY` dependency from CI. Local development on ARM/Apple Silicon continues using OpenAI embeddings.

  See the [Embedding Provider Configuration](https://devopstoolkit.ai/docs/mcp/setup/deployment#embedding-provider-configuration) for setup details, cloud provider options, and migration instructions. ([#384](https://github.com/vfarcic/dot-ai/issues/384))

### Other Changes

- **Gemini 3.1 Pro Upgrade**

  The Google AI provider now uses Gemini 3.1 Pro (`gemini-3.1-pro-preview`), replacing Gemini 3 Pro. Gemini 3.1 Pro offers improved thinking, better token efficiency, and more reliable tool usage for agentic workflows.

  Integration test timeouts for capability scanning and Helm operations have been increased to accommodate variance across model providers.
- **Claude Sonnet 4.6 Upgrade**

  The default Anthropic provider now uses Claude Sonnet 4.6 (`claude-sonnet-4-6`), replacing Claude Sonnet 4.5. Sonnet 4.6 delivers near-Opus intelligence with improved coding, long-context reasoning, and agent planning, while maintaining the same pricing tier. The Amazon Bedrock default model has also been updated to `global.anthropic.claude-sonnet-4-6`.


## [1.2.4] - 2026-02-16

### Bug Fixes

- **Plugin Readiness Probe Timing**

  The agentic-tools plugin readiness probe `initialDelaySeconds` is now 30 seconds (previously 5 seconds). The aggressive 5-second delay caused spurious readiness probe failures during pod startup, triggering unnecessary rolling restarts when the container needed more time to initialize.


## [1.2.3] - 2026-02-16

### Documentation

- **Documentation Restructured into AI Engine and MCP Sections**

  Documentation now reflects the actual product architecture with two top-level sections instead of a single MCP-centric hierarchy. The previous structure implied MCP was the only way to use DevOps AI Toolkit — the new structure presents the AI Engine as the product and MCP as one of several access methods alongside CLI.

  All tool guides (query, recommend, operate, remediate, etc.) now live under `ai-engine/tools/` with access-method-agnostic language. Setup documentation is split into server deployment (`ai-engine/setup/deployment.md`) and MCP client configuration (`mcp/index.md`). Organizational data guides (patterns, policies, concepts) are grouped under `ai-engine/organizational-data/`, and operations guides (observability, telemetry) under `ai-engine/operations/`. The old `guides/` and `setup/` directories with `mcp-` prefixed filenames are removed.

  See the [AI Engine documentation](https://devopstoolkit.ai/docs/ai-engine) and [MCP setup guide](https://devopstoolkit.ai/docs/mcp). ([#373](https://github.com/vfarcic/dot-ai/issues/373))


## [1.2.0] - 2026-02-11

### Features

- **Claude Opus 4.6 Model Support**

  The default Anthropic Opus model is now Claude Opus 4.6, replacing Claude Opus 4.5. Opus 4.6 brings a 1M token context window (beta), 128K max output tokens, adaptive thinking controls, and improved agentic coding performance—all at the same pricing as Opus 4.5.

  Set `AI_PROVIDER=anthropic_opus` to use the new model. No other configuration changes are required. ([#370](https://github.com/vfarcic/dot-ai/issues/370))

### Bug Fixes

- **Fix ESLint Lint Script**

  The `npm run lint` command now works correctly with the project's flat config (`eslint.config.js`). The `--ext .ts` flag was removed as it is not supported in flat config mode, which caused builds to fail locally. ([#370](https://github.com/vfarcic/dot-ai/issues/370))
- **User Prompts No Longer Require Category Field**

  User prompts loaded from external git repositories now correctly load when their YAML frontmatter contains only `name` and `description`. Previously, prompts missing the `category` field were silently skipped during loading, causing the prompts API to return fewer prompts than expected with no error or warning to the caller.

  The `category` field is now optional in prompt frontmatter validation, matching the fact that it was never included in API responses or used after parsing. ([#372](https://github.com/vfarcic/dot-ai/issues/372))


## [1.1.0] - 2026-02-06

### Features

- **REST API Route Registry with Complete OpenAPI Documentation**

  The REST API now provides complete OpenAPI documentation for all endpoints through a new route registry system. Previously, only tool endpoints (`/api/v1/tools/*`) were documented, while visualization, session, resource, and event endpoints lacked OpenAPI coverage. Adding new endpoints required manual updates to both the router and documentation, which frequently fell out of sync.

  All REST endpoints are now defined in a centralized route registry with Zod schemas for request and response validation. The OpenAPI specification at `/api/v1/openapi` is auto-generated from these schemas, ensuring documentation always matches implementation. Endpoints for visualizations, sessions, resources, events, prompts, and tools are fully documented with accurate request/response schemas and error responses.

  A mock server is available as a Docker image (`ghcr.io/vfarcic/dot-ai-mock-server:latest`) for integration testing and UI development. The mock server serves realistic fixture data for all endpoints, enabling Playwright tests and local development without a live cluster. Add it to docker-compose with `docker compose up mock-api` and point tests to `http://mock-api:3001`. ([#354](https://github.com/vfarcic/dot-ai/issues/354))
- **Knowledge Base System**

  Ingest, search, and query organizational knowledge from any source. Organizations often have valuable documentation scattered across Git repositories, wikis, and internal systems that AI assistants cannot access for context-aware recommendations.

  The `manageKnowledge` MCP tool provides three operations: `ingest` accepts document content with a source URI and automatically chunks it using semantic-aware text splitting, generating embeddings for vector storage; `search` performs semantic search across all ingested documents with optional URI filtering; `deleteByUri` removes all chunks for a specific document. Documents are automatically chunked at 1000 characters with 200 character overlap for context continuity. Re-ingesting a document automatically replaces previous chunks, handling cases where documents shrink without leaving orphan data.

  The HTTP API at `POST /api/v1/knowledge/ask` provides AI-synthesized answers for applications without built-in AI capability. The endpoint uses an agentic loop that can search multiple times to find relevant information, then synthesizes a natural language answer with source citations. A separate `DELETE /api/v1/knowledge/source/:sourceIdentifier` endpoint enables bulk deletion of all documents from a specific source, useful for GitKnowledgeSource cleanup operations.

  The `version` tool now reports knowledge-base collection status alongside other vector collections, showing whether the collection exists and how many chunks are stored.

  See the [Knowledge Base Guide](https://devopstoolkit.ai/docs/mcp/guides/mcp-knowledge-base-guide) for usage examples and integration patterns. ([#356](https://github.com/vfarcic/dot-ai/issues/356))

### Other Changes

- **Qdrant Operations Plugin Migration**

  Vector database operations now run through the agentic-tools plugin instead of being embedded in the MCP server. This architectural change removes ~2,500 lines of Qdrant-specific code from the MCP server and consolidates all vector storage operations into a single plugin.

  The plugin exposes 8 generic vector tools (vector_search, vector_store, vector_query, vector_get, vector_delete, vector_list, collection_initialize, collection_stats) that handle all storage mechanics. The MCP server remains responsible for embedding generation and domain logic, passing pre-computed vectors to the plugin. This separation enables future extensibility—users could swap Qdrant for another vector database by providing a plugin with the same interface.

  Plugin tool invocation is now unified across the codebase via a central registry (`invokePluginTool()`), replacing inconsistent patterns where some tools received `pluginManager` as a parameter while others used module-level setters. All kubectl, helm, shell, and vector tools now use the same invocation pattern.

  Qdrant configuration (`QDRANT_URL`, `QDRANT_API_KEY`) moves from MCP server to the agentic-tools plugin. Helm chart deployments handle this automatically. ([#359](https://github.com/vfarcic/dot-ai/issues/359))
- **ESLint 9.x Upgrade**

  Upgraded to ESLint 9.x with the new flat config format. The TypeScript ESLint packages were updated from v6 to v8, bringing improved type checking and stricter linting rules. This internal tooling update ensures compatibility with current ESLint ecosystem and enables better code quality checks during development. ([#365](https://github.com/vfarcic/dot-ai/issues/365))


## [1.0.3] - 2026-01-29

### Bug Fixes

- **Fixed Plugin Image Build Failure**

  Fixed agentic-tools plugin Docker build failing due to GitHub API rate limiting when downloading kubectl and helm. Now uses official container images (rancher/kubectl, alpine/helm) to copy binaries, matching the main Dockerfile pattern and enabling Renovate auto-updates. ([#347](https://github.com/vfarcic/dot-ai/issues/347))
- **Plugin Tools No Longer Exposed as MCP Tools**

  Plugin tools (kubectl_*, helm_*, shell_exec) are no longer registered as MCP tools. Previously, all 20+ plugin tools were exposed alongside the 7 built-in tools, consuming significant context tokens in AI clients even when users only needed core functionality.

  Plugin tools remain available internally for built-in tools like remediate and query to use via pluginManager.invokeTool(). Only the 7 built-in MCP tools (recommend, version, manageOrgData, remediate, operate, projectSetup, query) are now exposed to clients, reducing context overhead and keeping the tool list focused on user-facing capabilities. ([#347](https://github.com/vfarcic/dot-ai/issues/347))
- **Reduced Excessive Logging During Circuit Breaker Events**

  Fixed excessive log spam that occurred when the embedding API circuit breaker was open, which previously generated 130MB+ of logs within minutes from a single container. This caused log storage to fill rapidly, overwhelmed log aggregation systems (triggering Loki rate limiting), and made it difficult to find important logs.

  The circuit breaker now logs "circuit open" warnings only once per open period instead of for every blocked request. Resource sync operations batch circuit breaker failures and log a summary count rather than individual warnings per resource. Per-resource progress logs during capability scans have been removed since progress is available via the dedicated progress endpoint. Command executor logging has been reduced to summary-level output.

  These changes reduce log volume by 99%+ during circuit breaker scenarios while preserving all operationally important information. ([#348](https://github.com/vfarcic/dot-ai/issues/348))

### Breaking Changes

- **Kubernetes-Only Deployment**

  dot-ai now requires Kubernetes for deployment. Docker Compose, npx, and local standalone deployment options have been removed, along with ToolHive and kagent integration. This simplifies the codebase and documentation by establishing a single, consistent deployment model.

  The MCP server now uses HTTP transport exclusively—stdio transport has been removed. Users who previously ran dot-ai locally with stdio must now deploy to a Kubernetes cluster and connect via HTTP. The `TRANSPORT_TYPE` environment variable is no longer supported.

  All setup documentation has been consolidated into a single guide. Users should follow the [MCP Setup Guide](https://devopstoolkit.ai/docs/mcp/setup/mcp-setup) for installation and configuration. The guide covers Helm deployment, AI provider configuration, embedding setup, and MCP client configuration for Claude Code, Cursor, and other clients. ([#345](https://github.com/vfarcic/dot-ai/issues/345))

### Other Changes

- **Modular Plugin Architecture for kubectl Tools**

  Kubernetes operations now run through a modular plugin system instead of being embedded in the MCP server core. This architectural change separates concerns, enables independent testing and deployment of kubectl tools, and lays the groundwork for user-provided plugins.

  The `agentic-tools` plugin package contains all kubectl tools (kubectl_get, kubectl_apply, kubectl_describe, kubectl_logs, kubectl_events, kubectl_api_resources, kubectl_exec_command, and more) running as an HTTP service. The plugin communicates with the MCP server via describe/invoke hooks, allowing tools to be discovered at startup and invoked during agentic loops or direct API calls. The version tool now shows discovered plugin information including tool counts.

  Plugin deployment is handled through the Helm chart. Plugins can be deployed by the chart (provide `image` + `port`) or registered externally (provide `endpoint` only). The MCP server itself no longer requires Kubernetes RBAC permissions since all cluster operations route through the plugin, which has its own ServiceAccount with appropriate permissions. ([#343](https://github.com/vfarcic/dot-ai/issues/343))


## [1.0.1] - 2026-01-28

### Bug Fixes

- **Reduced Excessive Logging During Circuit Breaker Events**

  Fixed excessive log spam that occurred when the embedding API circuit breaker was open, which previously generated 130MB+ of logs within minutes from a single container. This caused log storage to fill rapidly, overwhelmed log aggregation systems (triggering Loki rate limiting), and made it difficult to find important logs.

  The circuit breaker now logs "circuit open" warnings only once per open period instead of for every blocked request. Resource sync operations batch circuit breaker failures and log a summary count rather than individual warnings per resource. Per-resource progress logs during capability scans have been removed since progress is available via the dedicated progress endpoint. Command executor logging has been reduced to summary-level output.

  These changes reduce log volume by 99%+ during circuit breaker scenarios while preserving all operationally important information. ([#348](https://github.com/vfarcic/dot-ai/issues/348))

### Breaking Changes

- **Kubernetes-Only Deployment**

  dot-ai now requires Kubernetes for deployment. Docker Compose, npx, and local standalone deployment options have been removed, along with ToolHive and kagent integration. This simplifies the codebase and documentation by establishing a single, consistent deployment model.

  The MCP server now uses HTTP transport exclusively—stdio transport has been removed. Users who previously ran dot-ai locally with stdio must now deploy to a Kubernetes cluster and connect via HTTP. The `TRANSPORT_TYPE` environment variable is no longer supported.

  All setup documentation has been consolidated into a single guide. Users should follow the [MCP Setup Guide](https://devopstoolkit.ai/docs/mcp/setup/mcp-setup) for installation and configuration. The guide covers Helm deployment, AI provider configuration, embedding setup, and MCP client configuration for Claude Code, Cursor, and other clients. ([#345](https://github.com/vfarcic/dot-ai/issues/345))

### Other Changes

- **Modular Plugin Architecture for kubectl Tools**

  Kubernetes operations now run through a modular plugin system instead of being embedded in the MCP server core. This architectural change separates concerns, enables independent testing and deployment of kubectl tools, and lays the groundwork for user-provided plugins.

  The `agentic-tools` plugin package contains all kubectl tools (kubectl_get, kubectl_apply, kubectl_describe, kubectl_logs, kubectl_events, kubectl_api_resources, kubectl_exec_command, and more) running as an HTTP service. The plugin communicates with the MCP server via describe/invoke hooks, allowing tools to be discovered at startup and invoked during agentic loops or direct API calls. The version tool now shows discovered plugin information including tool counts.

  Plugin deployment is handled through the Helm chart. Plugins can be deployed by the chart (provide `image` + `port`) or registered externally (provide `endpoint` only). The MCP server itself no longer requires Kubernetes RBAC permissions since all cluster operations route through the plugin, which has its own ServiceAccount with appropriate permissions. ([#343](https://github.com/vfarcic/dot-ai/issues/343))


## [0.195.0] - 2026-01-23

### Features

- **Global Annotations Support in Helm Chart**

  Apply custom annotations to all Kubernetes resources deployed by the Helm chart through a single `annotations` entry in values.yaml. Previously, adding annotations for tools like Reloader or compliance requirements meant manually editing manifests after deployment, using post-render hooks, or maintaining kustomize overlays—all of which added maintenance burden and were lost on chart upgrades.

  The chart now supports a top-level `annotations` map that propagates to all rendered resources including Deployments, Services, ServiceAccounts, Secrets, RBAC resources, and pod templates. Pod template annotations are particularly important for Reloader integration, which watches for annotation changes to trigger rolling updates when ConfigMaps or Secrets change. For resources that already support their own annotations (Ingress, Gateway), global annotations merge with resource-specific ones, with resource-specific taking precedence on key conflicts.

  Configure global annotations in your values file:
  ```yaml
  annotations:
    reloader.stakater.com/auto: "true"
    company.com/managed-by: "platform-team"
  ```

  See the [MCP Setup Guide](https://devopstoolkit.ai/docs/mcp/setup/mcp-setup) for configuration details. ([#336](https://github.com/vfarcic/dot-ai/issues/336))
- **Circuit Breaker for LLM API Rate Limits**

  Embedding operations now include circuit breaker protection to gracefully handle rate limits and API quota errors. Previously, when rate limits hit, dot-ai would retry rapidly without backoff, generating hundreds of identical errors and wasting API budget before failing.

  The circuit breaker monitors consecutive failures and temporarily blocks requests after 3 failures, giving the API time to recover. After a 30-second cooldown, it enters a half-open state to test if the service has recovered. Combined with the Vercel AI SDK's built-in exponential backoff (2s base delay with automatic `Retry-After` header support), this prevents cascading failures during sustained rate limit periods. Users see clear error messages when the circuit is open rather than repeated timeout errors.

  The circuit breaker works automatically with no configuration required. Monitor circuit breaker state using the `getCircuitBreakerStats()` function exposed from the embedding service. ([#337](https://github.com/vfarcic/dot-ai/issues/337))


## [0.194.1] - 2026-01-23

### Other Changes

- **Qdrant Query Performance Optimizations**

  Search operations in the Web UI are now significantly faster. Previously, keyword searches fetched up to 1000 documents from Qdrant and filtered them client-side in JavaScript, causing intermittent slowness as collections grew.

  Searches now use Qdrant's native text indexing for server-side filtering, reducing the data transferred and processed. Connection pooling (100 connections) eliminates connection recreation overhead, and increased concurrent operation limits (20 to 100) improve throughput for parallel requests. Existing collections automatically receive text indexes on upgrade without data loss or manual intervention. ([#338](https://github.com/vfarcic/dot-ai/issues/338))


## [0.194.0] - 2026-01-20

### Features

- **PostHog Telemetry for Usage Analytics**

  Anonymous usage telemetry helps improve dot-ai by tracking which tools are used, what errors occur, and which AI providers are popular. No personally identifiable information, queries, or cluster data is collected.

  Telemetry is enabled by default. Set `DOT_AI_TELEMETRY=false` to opt out. See the [Telemetry Guide](https://devopstoolkit.ai/docs/mcp/guides/telemetry-guide/) for full details on what's collected and privacy controls. ([#329](https://github.com/vfarcic/dot-ai/issues/329))


## [0.193.0] - 2026-01-16

### Features

- **Dashboard HTTP API Endpoints**

  Query Kubernetes resources programmatically with structured JSON responses for dashboard UIs. Previously, the only way to access cluster data was through the natural language `query` tool, which returns AI-synthesized summaries unsuitable for table rendering and programmatic access.

  New REST API endpoints provide everything dashboard developers need: `GET /api/v1/resources/kinds` lists all resource types with counts for sidebar navigation, `GET /api/v1/resources` returns filtered, paginated resource lists with optional live status from the Kubernetes API, and `GET /api/v1/resources/search` enables semantic search across all resources with relevance scores. Additional endpoints expose namespaces (`GET /api/v1/namespaces`), single resource details (`GET /api/v1/resource`), Kubernetes events (`GET /api/v1/events`), and pod logs (`GET /api/v1/logs`). The capability lookup now supports JSON-formatted queries (`{"kind":"Deployment","apiVersion":"apps/v1"}`) and returns printer columns for dynamic table generation matching `kubectl get` output.

  Session state persistence enables URL sharing and page refresh without re-running expensive AI queries. The `[visualization]` mode now returns a `sessionId`, and the new `GET /api/v1/sessions/{sessionId}` endpoint retrieves cached results in under 100ms.

  See the [Query Guide](https://devopstoolkit.ai/docs/mcp/guides/mcp-query-guide) and [Recommendation Guide](https://devopstoolkit.ai/docs/mcp/guides/mcp-recommendation-guide) for usage details. ([#328](https://github.com/vfarcic/dot-ai/issues/328))

### Other Changes

- **Towncrier Release Notes Infrastructure**

  Release notes now contain meaningful descriptions of what changed and why, instead of just artifact versions and changelog links. Previously, releases provided no context about new features, bug fixes, or breaking changes—users had to dig through commit history to understand what a release contained.

  The release workflow now uses towncrier to collect changelog fragments that accumulate as features merge, then combines them into rich release notes when a version is published. Contributors create simple markdown files in `changelog.d/` describing their changes, and the `/changelog-fragment` skill automates this during the `/prd-done` workflow. Release timing is now controlled—releases happen when maintainers push a version tag or trigger the workflow manually, not automatically on every merge.

  The release workflow supports two modes: full releases (tag push or manual trigger) publish all artifacts with generated notes, while notes-only mode updates release descriptions without republishing artifacts—useful for retroactive cleanup of existing releases. ([#331](https://github.com/vfarcic/dot-ai/issues/331))


## [0.180.0] - 2026-01-15

### Features

- **Web UI Visualizations for All Tools**

  All MCP tools now generate visualization URLs that transform complex JSON responses into intuitive visual dashboards. Previously, tool responses were JSON-only, requiring users to mentally parse technical output to understand what happened.

  The `recommend` tool displays solution comparison cards with scores, resource topology diagrams showing what each solution would create, and pattern/policy usage tables. The `remediate` tool renders investigation flowcharts showing the diagnostic path taken, root cause cards with confidence levels, and risk-colored action cards (green/yellow/red) for proposed remediations. The `operate` tool provides change summary cards with create/update/delete counts, before/after topology diffs, and syntax-highlighted command previews. The `version` tool shows system health as a dashboard with status indicators for each component, connection tables, and capability summaries. Multi-session visualizations are supported—when comparing multiple solutions, a single URL displays all of them together.

  Set `WEB_UI_BASE_URL` to your dot-ai-ui instance URL to enable visualizations. Each tool response then includes a `visualizationUrl` field. Open it in your browser to see the rendered dashboard. Use `?reload=true` on any visualization URL to regenerate it after session state changes—useful for seeing updated results after executing a remediation or operation.

  See the [Recommendation Guide](https://devopstoolkit.ai/docs/mcp/guides/mcp-recommendation-guide), [Remediation Guide](https://devopstoolkit.ai/docs/mcp/guides/mcp-remediate-guide), [Operate Guide](https://devopstoolkit.ai/docs/mcp/guides/mcp-operate-guide), and [Version Guide](https://devopstoolkit.ai/docs/mcp/guides/mcp-version-guide) for examples and screenshots. ([#320](https://github.com/vfarcic/dot-ai/issues/320))
