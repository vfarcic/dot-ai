# AI Engine Deployment

**Deploy the DevOps AI Toolkit Engine to Kubernetes using Helm chart — production-ready deployment.**

> **For the easiest setup**, we recommend installing the complete dot-ai stack which includes all components pre-configured. See the [Stack Installation Guide](https://devopstoolkit.ai/docs/stack).
>
> Continue below if you want to install components individually (for granular control over configuration).

## Overview

The DevOps AI Toolkit Engine provides:

1. **Kubernetes Deployment Recommendations** — AI-powered application deployment assistance with enhanced semantic understanding
2. **Cluster Query** — Natural language interface for querying cluster resources, status, and health
3. **Capability Management** — Discover and store semantic resource capabilities for intelligent recommendation matching
4. **Pattern Management** — Organizational deployment patterns that enhance AI recommendations
5. **Policy Management** — Governance policies that guide users toward compliant configurations with optional Kyverno enforcement
6. **Kubernetes Issue Remediation** — AI-powered root cause analysis and automated remediation
7. **Shared Prompts Library** — Centralized prompt sharing via native slash commands
8. **REST API Gateway** — HTTP endpoints for all toolkit capabilities

Access these tools through [MCP clients](/docs/mcp) or the [CLI](https://devopstoolkit.ai/docs/cli).

## What You Get

- **Production Kubernetes Deployment** — Scalable deployment with proper resource management
- **Integrated Qdrant Database** — Vector database for capability and pattern management
- **External Access** — Ingress configuration for team collaboration
- **Resource Management** — Proper CPU/memory limits and requests
- **Authentication** — [Static token](authentication.md#static-token) (default) and [OAuth](authentication.md#oauth) (opt-in, requires HTTPS)
- **Security** — RBAC and ServiceAccount configuration

## Prerequisites

- Kubernetes cluster (1.19+) with kubectl access
- Helm 3.x installed
- AI model API key (default: Anthropic). See [AI Model Configuration](#ai-model-configuration) for available model options.
- Ingress controller (any standard controller)

## Quick Start (5 Minutes)

### Step 1: Set Environment Variables

Export your API key and configure authentication:

```bash
# Required
export ANTHROPIC_API_KEY="sk-ant-api03-..."

# Required — static token for REST API, CI/CD, and MCP clients without OAuth
export DOT_AI_AUTH_TOKEN=$(openssl rand -base64 32)

# Ingress class - change to match your ingress controller (traefik, haproxy, etc.)
export INGRESS_CLASS_NAME="nginx"
```

### Step 2: Install the Controller

Install the dot-ai-controller to enable autonomous cluster operations:

```bash
# Set the controller version from https://github.com/vfarcic/dot-ai-controller/pkgs/container/dot-ai-controller%2Fcharts%2Fdot-ai-controller
export DOT_AI_CONTROLLER_VERSION="..."

# Install controller (includes CRDs for Solution and RemediationPolicy)
helm install dot-ai-controller \
  oci://ghcr.io/vfarcic/dot-ai-controller/charts/dot-ai-controller:$DOT_AI_CONTROLLER_VERSION \
  --namespace dot-ai \
  --create-namespace \
  --wait
```

The controller provides CRDs for autonomous cluster operations. Create Custom Resources like CapabilityScanConfig, Solution, RemediationPolicy, or ResourceSyncConfig to enable features such as capability scanning, solution tracking, and more. See the [Controller Setup Guide](https://devopstoolkit.ai/docs/controller/setup-guide) for complete details.

### Step 3: Install the Server

Install the server using the published Helm chart:

```bash
# Set the version from https://github.com/vfarcic/dot-ai/pkgs/container/dot-ai%2Fcharts%2Fdot-ai
export DOT_AI_VERSION="..."

helm install dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
  --set secrets.anthropic.apiKey="$ANTHROPIC_API_KEY" \
  --set secrets.auth.token="$DOT_AI_AUTH_TOKEN" \
  --set localEmbeddings.enabled=true \
  --set ingress.enabled=true \
  --set ingress.className="$INGRESS_CLASS_NAME" \
  --set ingress.host="dot-ai.127.0.0.1.nip.io" \
  --set controller.enabled=true \
  --namespace dot-ai \
  --wait
```

**Notes**:
- **Authentication**: `DOT_AI_AUTH_TOKEN` is required and provides shared token auth for REST API, CI/CD, and MCP clients without OAuth. To enable OAuth with individual user identity, set `dex.enabled: true` (requires HTTPS). See [Authentication](authentication.md) for details.
- `localEmbeddings.enabled=true` deploys an in-cluster embedding service ([HuggingFace TEI](https://github.com/huggingface/text-embeddings-inference)) so semantic search works without any embedding API keys. See [Local Embeddings](#local-embeddings-zero-config) for details.
- Replace `dot-ai.127.0.0.1.nip.io` with your desired hostname for external access.
- For enhanced security, create a secret named `dot-ai-secrets` with keys `anthropic-api-key` and `auth-token` instead of using `--set` arguments.
- For all available configuration options, see the [Helm values file](https://github.com/vfarcic/dot-ai/blob/main/charts/values.yaml).
- **Global annotations**: Add annotations to all Kubernetes resources using `annotations` in your values file (e.g., for [Reloader](https://github.com/stakater/Reloader) integration: `reloader.stakater.com/auto: "true"`).
- **Custom endpoints** (OpenRouter, self-hosted): See [Custom Endpoint Configuration](#custom-endpoint-configuration) for environment variables, then use `--set` or values file with `ai.customEndpoint.enabled=true` and `ai.customEndpoint.baseURL`.
- **Observability/Tracing**: Add tracing environment variables via `extraEnv` in your values file. See [Observability Guide](../operations/observability.md) for complete configuration.
- **User-Defined Prompts**: Load custom prompts from your git repository via `extraEnv`. See [User-Defined Prompts](../tools/prompts.md#user-defined-prompts) for configuration.
- **GitOps push targets**: `gitops.allowedRepoHosts` lists the repository hosts the `pushToGit` stage may push to, and defaults to `["github.com", "www.github.com"]`. Pushing to GitLab, Bitbucket, or a self-hosted host requires adding it. See [GitOps Repository Host Allowlist](#gitops-repository-host-allowlist).

### Step 4: Connect a Client

With the server running, connect using your preferred access method:

- **[MCP Client Setup](/docs/mcp)** — Connect via MCP protocol from Claude Code, Cursor, or other MCP clients. MCP clients with OAuth support authenticate via browser automatically; others use the static token.
- **[CLI](https://devopstoolkit.ai/docs/cli)** — Use the command-line interface for terminal and CI/CD pipelines

## Capability Scanning for AI Recommendations

Many MCP tools depend on **capability data** to function:

- **recommend**: Uses capabilities to find resources matching your deployment intent
- **manageOrgData** (patterns): References capabilities when applying organizational patterns
- **manageOrgData** (policies): Validates resources against stored capability metadata

Without capability data, these tools may not work or will produce poor results.

### Enabling Capability Scanning

Create a `CapabilityScanConfig` CR to enable autonomous capability discovery. The controller watches for CRD changes and automatically scans new resources. See the [Capability Scan Guide](https://devopstoolkit.ai/docs/controller/capability-scan-guide) for setup instructions.

## AI Model Configuration

The DevOps AI Toolkit supports multiple AI models. Choose your model by setting the `AI_PROVIDER` environment variable.

### Model Requirements

All AI models must meet these minimum requirements:
- **Context window**: 200K+ tokens (some tools like capability scanning use large context)
- **Output tokens**: 8K+ tokens (for YAML generation and policy creation)
- **Function calling**: Required for MCP tool interactions

### Available Models

| Provider | Model | AI_PROVIDER | API Key Required | Recommended |
|----------|-------|-------------|------------------|-------------|
| **Anthropic** | Claude Haiku 4.5 | `anthropic_haiku` | `ANTHROPIC_API_KEY` | Yes |
| **Anthropic** | Claude Opus 4.6 | `anthropic_opus` | `ANTHROPIC_API_KEY` | Yes |
| **Anthropic** | Claude Sonnet 4.6 | `anthropic` | `ANTHROPIC_API_KEY` | Yes |
| **AWS** | Amazon Bedrock | `amazon_bedrock` | AWS credentials ([see setup](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-files.html)) | Yes |
| **Google** | Gemini 3.1 Pro | `google` | `GOOGLE_GENERATIVE_AI_API_KEY` | Yes (might be slow) |
| **Google** | Gemini 3 Flash | `google_flash` | `GOOGLE_GENERATIVE_AI_API_KEY` | Yes (preview) |
| **Host** | Host Environment LLM | `host` | None (uses host's AI) | Yes (if supported) |
| **Moonshot AI** | Kimi K2.5 | `kimi` | `MOONSHOT_API_KEY` | Yes |
| **Alibaba** | Qwen 3.5 Plus | `alibaba` | `ALIBABA_API_KEY` | Yes |
| **GitHub Copilot** | Claude Sonnet 4.6 (via Copilot) | `copilot` | `GITHUB_COPILOT_TOKEN` | Yes |
| **OpenAI** | GPT-5.4 | `openai` | `OPENAI_API_KEY` | No * |
| **xAI** | Grok-4 | `xai` | `XAI_API_KEY` | No * |

> **Migration note**: `AI_PROVIDER=kimi_thinking` was removed. If you were using that value, switch to `AI_PROVIDER=kimi` — Kimi K2.5 includes thinking mode by default.

\* **Note**: These models may not perform as well as other providers for complex DevOps reasoning tasks.

### Models Not Supported

| Provider | Model | Reason |
|----------|-------|--------|
| **DeepSeek** | DeepSeek V3.2 (`deepseek-chat`) | 128K context limit insufficient for heavy workflows |
| **DeepSeek** | DeepSeek R1 (`deepseek-reasoner`) | 64K context limit insufficient for most workflows |

**Why DeepSeek is not supported**: Integration testing revealed that DeepSeek's context window limitations (128K for V3.2, 64K for R1) cause failures in context-heavy operations like Kyverno policy generation, which can exceed 130K tokens. The toolkit requires 200K+ context for reliable operation across all features.

### Helm Configuration

Set AI provider in your Helm values:

```yaml
ai:
  provider: anthropic_haiku  # or anthropic, anthropic_opus, google, etc.

secrets:
  anthropic:
    apiKey: "your-api-key"
```

Or via `--set`:

```bash
helm install dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
  --set ai.provider=anthropic_haiku \
  --set secrets.anthropic.apiKey="$ANTHROPIC_API_KEY" \
  # ... other settings
```

#### GitHub Copilot (no per-token billing)

Use your existing GitHub Copilot subscription instead of a pay-per-token API:

> **Important — unofficial integration notice**
>
> This provider sends requests directly to `api.githubcopilot.com` using VS Code-style
> headers (`Copilot-Integration-Id: vscode-chat`, `Editor-Version: vscode/1.104.1`).
> This mirrors the approach used by other third-party tools (e.g. `opencode`) — it is
> **not** an officially documented or supported GitHub API path.
>
> Operators should be aware of the following before deploying:
>
> - ❌ **May break without notice.** GitHub may change the Copilot API, required headers,
>   or authentication model at any time.
> - 🎯 **Terms of service.** Review the GitHub Copilot terms for your subscription tier
>   (Individual, Business, or Enterprise). Third-party clients using VS Code-style headers
>   may not be permitted under all tiers.
> - 🔧 **No official support from GitHub.** Issues caused by API changes cannot be resolved
>   through GitHub support.

```bash
# Set your GitHub OAuth token (gho_* prefix, from a Copilot-enabled account)
# Obtain one with: gh auth token  (requires gh CLI)
export GITHUB_COPILOT_TOKEN="gho_..."

helm install dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
  --set ai.provider=copilot \
  --set secrets.copilot.token="$GITHUB_COPILOT_TOKEN" \
  --set secrets.auth.token="$DOT_AI_AUTH_TOKEN" \
  --set ingress.enabled=true \
  --set ingress.className="$INGRESS_CLASS_NAME" \
  --set ingress.host="dot-ai.127.0.0.1.nip.io" \
  --namespace dot-ai \
  --wait
```

Supported token formats: `gho_*` (OAuth, recommended) and `ghu_*` (GitHub App). Personal access tokens (`github_pat_*` fine-grained PATs and `ghp_*` classic PATs) are not supported by `api.githubcopilot.com`. The resolver checks `GITHUB_COPILOT_TOKEN`, `GH_TOKEN`, and `GITHUB_TOKEN` env vars in that priority order, taking the first one holding a *supported* token — an unsupported token in an earlier variable does not mask a usable one in a later variable. Note: the `gh auth token` CLI fallback is not available in Kubernetes deployments where `gh` is not installed — supply the token explicitly via the env var.

**`GH_TOKEN` and `GITHUB_TOKEN` are general-purpose GitHub credentials**, typically set for the `gh` CLI, GitHub Actions, or Terraform rather than for Copilot. If either holds a `gho_*`/`ghu_*` token, the resolver will use it as the Bearer credential against `api.githubcopilot.com` — an audience it may not have been issued for. This is deliberate, because it makes `gh auth login` work as a zero-config local setup, but it means a token provisioned for one purpose can be spent on Copilot inference. To keep the credential explicit, set `GITHUB_COPILOT_TOKEN` and leave the other two unset. In Kubernetes this is the default: the chart maps only `secrets.copilot.token` into `GITHUB_COPILOT_TOKEN` ([`deployment.yaml`](https://github.com/vfarcic/dot-ai/blob/main/charts/templates/deployment.yaml)), so `GH_TOKEN` and `GITHUB_TOKEN` reach a pod only if you add them yourself via `extraEnv`.

**AI Keys Are Optional**: The MCP server starts successfully without AI API keys. Tools like **Shared Prompts Library** and **REST API Gateway** work without AI. AI-powered tools (deployment recommendations, remediation, pattern/policy management, capability scanning) require AI keys (unless using the `host` provider) and will show helpful error messages when accessed without configuration.

### Retry Tuning (Optional)

The Vercel AI SDK retries transient failures (HTTP 429/5xx and network errors) with exponential backoff. The dot-ai server configures `maxRetries` per operation so you can trade resilience against responsiveness:

| Operation | Default `maxRetries` | Helm value | Env var (runtime) |
|-----------|----------------------|------------|-------------------|
| `embeddings` (single + batch) | `4` | `ai.retries.embeddings` | `DOT_AI_AI_MAX_RETRIES_EMBEDDINGS` |
| `chat` (single-turn `generateText`) | `2` | `ai.retries.chat` | `DOT_AI_AI_MAX_RETRIES_CHAT` |
| `tool_loop` (agentic multi-step) | `2` | `ai.retries.toolLoop` | `DOT_AI_AI_MAX_RETRIES_TOOL_LOOP` |
| `wrap_up` (final summary after a tool loop) | `1` | `ai.retries.wrapUp` | `DOT_AI_AI_MAX_RETRIES_WRAP_UP` |

Set `ai.retries.default` (env var `DOT_AI_AI_MAX_RETRIES`) to override every operation with the same value. A per-operation value always wins over the global one. Values must be non-negative integers; empty or invalid values fall back to the next level (per-op, then global, then the built-in default above). Set a value to `0` to disable retries for an operation.

Configure via typed Helm values (preferred):

```yaml
ai:
  retries:
    chat: "1"            # fail interactive chat fast
    embeddings: "6"      # tolerate flaky embedding endpoints
```

Or via `--set`:

```bash
helm install dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
  --set ai.retries.chat="1" \
  --set ai.retries.embeddings="6" \
  # ... other settings
```

The chart templates these into the env vars consumed by `src/core/ai-retry-config.ts`. As a fallback, you can still set the env vars directly via `extraEnv` (useful for testing without re-rendering the chart):

```yaml
extraEnv:
  - name: DOT_AI_AI_MAX_RETRIES_CHAT
    value: "1"
```

#### Verifying the rendered env vars

You can preview exactly which env vars the chart will inject before installing. With the defaults (empty values), no `DOT_AI_AI_MAX_RETRIES*` env vars are rendered and the per-operation defaults in `src/core/ai-retry-config.ts` take effect:

```bash
$ helm template dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
    --set secrets.auth.token=t --set secrets.anthropic.apiKey=k \
  | grep DOT_AI_AI_MAX_RETRIES
# (no output — no retry env vars rendered, defaults from code apply)
```

With overrides, only the env vars you set are emitted:

```bash
$ helm template dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
    --set secrets.auth.token=t --set secrets.anthropic.apiKey=k \
    --set ai.retries.chat=1 --set ai.retries.embeddings=6 \
  | grep -A1 DOT_AI_AI_MAX_RETRIES
        - name: DOT_AI_AI_MAX_RETRIES_EMBEDDINGS
          value: "6"
        - name: DOT_AI_AI_MAX_RETRIES_CHAT
          value: "1"
```

## Progress Notifications for Long-Running Calls

Some tool calls take minutes. `recommend` in particular can run for well over two minutes on a large cluster, and for most of that time it is blocked on the AI provider with no bytes flowing. A proxy or load balancer sitting in front of the server sees an idle connection and drops it — the server finishes the work, but the client already gave up.

To prevent that, the server emits MCP `notifications/progress` for the whole duration of every tool call, driven by a fixed-interval heartbeat. The heartbeat guarantees traffic on the connection regardless of what the tool is doing internally; `recommend` layers human-readable phase labels on top of it ("Searching organizational knowledge…", "Generating configuration questions (2/3)…"), which clients that surface progress messages will display.

Progress is **opt-in per call**. A client opts in by sending `_meta.progressToken` on `tools/call` — most MCP SDKs do this automatically when the caller registers a progress handler. Clients that send no token, and all REST API callers, are completely unaffected.

### Sizing the heartbeat against your load balancer

The interval must be comfortably shorter than the idle timeout of every hop between the client and the server. The default of 20s is chosen to sit inside a 60s idle timeout, which is the default for an AWS ALB and for most nginx-style proxies.

| Your shortest idle timeout | Recommended `heartbeatIntervalMs` |
|----------------------------|-----------------------------------|
| 60s (AWS ALB default, common nginx default) | `20000` (the built-in default — no configuration needed) |
| 30s | `10000` |
| 120s or higher | `20000` is still fine; raising it only reduces notification volume |

If in-flight requests are still being dropped, the idle timeout on some hop is shorter than your interval. Lower the interval rather than raising the timeout.

### Configuration

| Setting | Default | Helm value | Env var (runtime) |
|---------|---------|------------|-------------------|
| Heartbeat interval, in milliseconds | `20000` | `mcp.progress.heartbeatIntervalMs` | `DOT_AI_MCP_PROGRESS_INTERVAL_MS` |

Configure via typed Helm values (preferred):

```yaml
mcp:
  progress:
    heartbeatIntervalMs: "10000"   # for a proxy with a 30s idle timeout
```

Or via `--set`:

```bash
helm install dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
  --set mcp.progress.heartbeatIntervalMs="10000" \
  # ... other settings
```

Leaving the value empty (the default) renders no env var at all, and the built-in 20s interval applies:

```bash
$ helm template dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
    --set secrets.auth.token=t --set secrets.anthropic.apiKey=k \
  | grep DOT_AI_MCP_PROGRESS_INTERVAL_MS
# (no output — no env var rendered, the 20s default from code applies)
```

Setting it emits the env var:

```bash
$ helm template dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
    --set secrets.auth.token=t --set secrets.anthropic.apiKey=k \
    --set mcp.progress.heartbeatIntervalMs=10000 \
  | grep -A1 DOT_AI_MCP_PROGRESS_INTERVAL_MS
        - name: DOT_AI_MCP_PROGRESS_INTERVAL_MS
          value: "10000"
```

### Client timeout behavior

The heartbeat solves the proxy/load-balancer problem unconditionally. Whether it also prevents the *client* from timing out depends on the client, because a client enforces its own deadline independently of any network hop:

| Client | Sends `progressToken`? | Extends its own deadline on progress? | What you need to do |
|--------|------------------------|----------------------------------------|---------------------|
| **Claude Code** | Yes, automatically | Yes — it resets its own idle timer on every notification | Nothing |
| **MCP TypeScript SDK** (custom clients) | Only if you register an `onprogress` handler | Only if you pass `resetTimeoutOnProgress` | Pass both, see below |
| **Cursor** | Not verified | Not verified | Test before relying on it |

Claude Code needs no configuration. It registers a progress handler on every tool call, so the token is sent automatically, and it resets its own idle timeout (default 300s for a remote HTTP server, `CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT`) each time a notification arrives.

If you are building a client directly on the MCP TypeScript SDK, the default request timeout is 60s and progress alone does not extend it. Pass both options:

```typescript
await client.callTool(
  { name: 'recommend', arguments: { /* ... */ } },
  undefined,
  {
    onprogress: p => console.log(p.message),  // makes the SDK send the progressToken
    resetTimeoutOnProgress: true,             // extends the deadline on each notification
    timeout: 60000,
    maxTotalTimeout: 300000,                  // absolute ceiling, never extended
  }
);
```

Without `resetTimeoutOnProgress`, such a client aborts at 60s no matter how much progress the server reports.

## Embedding Provider Configuration

The DevOps AI Toolkit supports multiple embedding providers for semantic search in pattern management, capability discovery, and policy matching.

### Local Embeddings (Zero-Config) {#local-embeddings-zero-config}

The recommended setup for new deployments. An in-cluster [HuggingFace Text Embeddings Inference (TEI)](https://github.com/huggingface/text-embeddings-inference) service provides embeddings without any API keys.

```yaml
localEmbeddings:
  enabled: true   # Deploys TEI with all-MiniLM-L6-v2 (384 dimensions)
```

This is already included in the [Quick Start](#quick-start-5-minutes) above. No additional configuration needed.

| Property | Value |
|----------|-------|
| **Model** | `all-MiniLM-L6-v2` (384 dimensions) |
| **Resource footprint** | ~256 MB RAM, 250m CPU (request) |
| **GPU** | Not required |
| **Architecture** | amd64 only (no ARM64/Apple Silicon — see [TEI issue #769](https://github.com/huggingface/text-embeddings-inference/issues/769)). On mixed clusters, pin the pod to amd64 nodes — see [Pod scheduling](#local-embeddings-scheduling) |

To customize the model or resources:

```yaml
localEmbeddings:
  enabled: true
  model: "sentence-transformers/all-MiniLM-L6-v2"  # Any TEI-compatible model
  dimensions: 384          # Must match model output dimensions
  resources:
    requests:
      cpu: "250m"
      memory: "256Mi"
    limits:
      cpu: "1"
      memory: "512Mi"
```

#### Embedding model prefetch (HuggingFace Xet workaround) {#local-embeddings-prefetch}

TEI's built-in downloader cannot fetch **embedding models** whose weights are served from HuggingFace's [Xet](https://huggingface.co/docs/hub/en/storage-backends) storage backend — the local-embeddings pod crash-loops at startup with `Weights not found: Header content-range is missing`. If you hit this, enable `prefetch`: an init container downloads the embedding model with a Xet-aware `huggingface_hub` client into a shared volume, and TEI then loads it locally (`HF_HUB_OFFLINE=1`) instead of using its own downloader.

```yaml
localEmbeddings:
  enabled: true
  prefetch:
    enabled: true                   # default: false
    image: "python:3.12-slim"       # downloader image; installs huggingface_hub[hf_xet]
```

> ⚠️ **When to leave it off (the default):** prefetch requires PyPI **and** HuggingFace to be reachable at pod startup and only supports **public, non-gated** models (no `HF_TOKEN` is passed). Leave it disabled for air-gapped clusters, gated/private models, a `model:` set to a local path, or a custom pre-baked TEI image — in those cases prefetch would break a setup that otherwise works.

#### Pod scheduling (nodeSelector, affinity, tolerations) {#local-embeddings-scheduling}

By default the embeddings pod carries no scheduling constraints, so the scheduler places it on any node with room. That is the wrong node when only some of your nodes can run it — a mixed-architecture cluster (the TEI image is amd64 only, see the table above), a dedicated or accelerator node pool, or nodes reserved behind taints. Three optional values add the standard Kubernetes scheduling fields to the local-embeddings Deployment, and to nothing else in the chart:

```yaml
localEmbeddings:
  enabled: true
  nodeSelector:                     # Node labels the pod must match
    kubernetes.io/arch: amd64
  affinity:                         # Standard node/pod affinity and anti-affinity rules
    nodeAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        nodeSelectorTerms:
          - matchExpressions:
              - key: node-pool
                operator: In
                values:
                  - embeddings
  tolerations:                      # Taints the pod tolerates
    - key: dedicated
      operator: Equal
      value: embeddings
      effect: NoSchedule
```

Each value is independent — set only the ones you need. What you provide is passed through verbatim to `spec.template.spec` of the local-embeddings Deployment, so any valid Kubernetes [pod-to-node assignment](https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/) or [taint and toleration](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/) syntax works. All three are empty by default and are omitted from the rendered manifest entirely, so an existing install schedules exactly as before until you set one.

> ⚠️ **On mixed-architecture clusters, pin to amd64.** The TEI image is amd64 only ([TEI issue #769](https://github.com/huggingface/text-embeddings-inference/issues/769)), so on a cluster that also has ARM64 nodes the embeddings pod can be placed on a node it cannot run on. Setting `nodeSelector: {kubernetes.io/arch: amd64}` keeps it on nodes where it starts. These values control **where** the pod is scheduled — they do not make TEI run on an unsupported architecture.

To disable local embeddings (e.g., if using a cloud provider instead):

```yaml
localEmbeddings:
  enabled: false
```

### Cloud Embedding Providers

Use a cloud provider if you need higher-quality embeddings or are already paying for an API key.

| Provider | EMBEDDINGS_PROVIDER | Model | Dimensions | API Key Required |
|----------|-------------------|-------|------------|------------------|
| **Amazon Bedrock** | `amazon_bedrock` | `amazon.titan-embed-text-v2:0` | 1024 | AWS credentials |
| **Google** | `google` | `gemini-embedding-001` | 768 | `GOOGLE_API_KEY` |
| **OpenAI** | `openai` | `text-embedding-3-small` | 1536 | `OPENAI_API_KEY` |

Set the cloud embedding provider via `extraEnv` in your values file:

```yaml
localEmbeddings:
  enabled: false   # Disable local embeddings when using a cloud provider

secrets:
  openai:
    apiKey: "your-openai-key"

# Only needed if using a non-OpenAI embedding provider:
extraEnv:
  - name: EMBEDDINGS_PROVIDER
    value: "google"
  - name: GOOGLE_API_KEY
    valueFrom:
      secretKeyRef:
        name: dot-ai-secrets
        key: google-api-key
```

**Notes:**
- **Same Provider**: If using the same provider for both AI models and embeddings (e.g., `AI_PROVIDER=google` and `EMBEDDINGS_PROVIDER=google`), you only need to set one API key
- **Mixed Providers**: You can use different providers for AI models and embeddings (e.g., `AI_PROVIDER=anthropic` with `EMBEDDINGS_PROVIDER=google`)
- **Embedding Support**: Not all AI model providers support embeddings. Anthropic does not provide embeddings; use OpenAI, Google, Amazon Bedrock, or local embeddings

### Switching Embedding Providers (Migration)

Switching between embedding providers (e.g., from OpenAI 1536-dim to local 384-dim) requires re-embedding all stored data because vector dimensions differ between models. A REST API endpoint handles this automatically.

**Migrate all collections:**

```bash
curl -X POST https://your-dot-ai-host/api/v1/embeddings/migrate
```

**Migrate a single collection:**

```bash
curl -X POST https://your-dot-ai-host/api/v1/embeddings/migrate \
  -H "Content-Type: application/json" \
  -d '{"collection": "patterns"}'
```

The endpoint re-embeds all points using the currently configured provider. Collections where vector dimensions already match the target are skipped. The response reports per-collection results:

```json
{
  "success": true,
  "data": {
    "collections": [
      {
        "collection": "patterns",
        "status": "migrated",
        "previousDimensions": 1536,
        "newDimensions": 384,
        "total": 42,
        "processed": 42,
        "failed": 0
      }
    ],
    "summary": {
      "totalCollections": 1,
      "migrated": 1,
      "skipped": 0,
      "failed": 0
    }
  }
}
```

The migration endpoint is also available via the auto-generated CLI (`dot-ai embeddings migrate`).

## Custom Endpoint Configuration

You can configure custom OpenAI-compatible endpoints for AI models. This enables using alternative providers like OpenRouter, self-hosted models, or air-gapped deployments.

### In-Cluster Ollama Example

Deploy with a self-hosted Ollama service running in the same Kubernetes cluster:

**Create a `values.yaml` file:**
```yaml
ai:
  provider: openai
  model: "llama3.3:70b"  # Your self-hosted model
  customEndpoint:
    enabled: true
    baseURL: "http://ollama-service.default.svc.cluster.local:11434/v1"

localEmbeddings:
  enabled: true   # Use local embeddings instead of OpenAI

secrets:
  customLlm:
    apiKey: "ollama"  # Ollama doesn't require authentication
```

**Install with custom values:**
```bash
helm install dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
  --values values.yaml \
  --create-namespace \
  --namespace dot-ai \
  --wait
```

### Other Self-Hosted Options

**vLLM (Self-Hosted):**
```yaml
ai:
  provider: openai
  model: "meta-llama/Llama-3.1-70B-Instruct"
  customEndpoint:
    enabled: true
    baseURL: "http://vllm-service:8000/v1"

localEmbeddings:
  enabled: true

secrets:
  customLlm:
    apiKey: "dummy"  # vLLM may not require authentication
```

**LocalAI (Self-Hosted):**
```yaml
ai:
  provider: openai
  model: "your-model-name"
  customEndpoint:
    enabled: true
    baseURL: "http://localai-service:8080/v1"

localEmbeddings:
  enabled: true

secrets:
  customLlm:
    apiKey: "dummy"
```

### OpenRouter Example

OpenRouter provides access to 100+ LLM models from multiple providers:

```yaml
ai:
  provider: openai
  model: "anthropic/claude-haiku-4.5"
  customEndpoint:
    enabled: true
    baseURL: "https://openrouter.ai/api/v1"

localEmbeddings:
  enabled: true   # OpenRouter doesn't support embeddings; use local instead

secrets:
  customLlm:
    apiKey: "sk-or-v1-your-key-here"
```

Get your OpenRouter API key at [https://openrouter.ai/](https://openrouter.ai/)

### Custom Headers

Pass custom HTTP headers to AI provider APIs using `ai.customEndpoint.headers`. Headers are specified as a JSON string and sent with every LLM request. Custom headers are merged with provider-specific defaults (e.g., the Anthropic beta header), with your custom headers taking precedence on conflicts.

This is useful for enterprise LLM gateways and proxies that require authentication, versioning, or routing headers.

**Example — corporate proxy with authentication headers:**

```yaml
ai:
  provider: anthropic
  customEndpoint:
    enabled: true
    baseURL: "https://proxy.corp.example.com/anthropic"
    headers: '{"x-api-version": "2026-02-20", "x-proxy-auth": "token123"}'

secrets:
  anthropic:
    apiKey: "your-anthropic-key"
```

**Notes:**
- `headers` must be valid JSON (e.g., `'{"key": "value"}'`). Invalid JSON is ignored with a warning.
- Headers apply to LLM requests only, not embeddings.
- Custom headers override provider defaults when the same header key is used.

#### Anthropic Proxies with Bearer Authentication

The Anthropic API uses `x-api-key` for authentication by default. If your corporate proxy requires `Authorization: Bearer` authentication instead, include an `Authorization` header in your custom headers. dot-ai automatically detects this and switches the Anthropic SDK to Bearer token mode.

```yaml
ai:
  provider: anthropic
  customEndpoint:
    enabled: true
    baseURL: "https://proxy.corp.example.com/anthropic/v1"
    headers: '{"Authorization": "Bearer your-proxy-token", "version": "2026-02-20"}'
```

The Bearer token value comes from the `Authorization` header you provide. The `Authorization` header is handled by the SDK's auth mechanism and won't be duplicated in the request. Other providers (OpenAI, Google, xAI) already use Bearer auth by default, so this only applies to Anthropic.

### Native Provider with Custom Base URL

By default, setting a custom base URL without specifying a provider routes requests through an OpenAI-compatible endpoint. If your proxy fronts a non-OpenAI provider (e.g., Anthropic), you can preserve native provider features — such as cache control, extended context, and native tool calling — by explicitly setting the provider.

**Example — Anthropic proxy with native features preserved:**

```yaml
ai:
  provider: anthropic  # Preserves Anthropic-specific features (cache control, extended context)
  customEndpoint:
    enabled: true
    baseURL: "https://proxy.corp.example.com/anthropic"

secrets:
  anthropic:
    apiKey: "your-anthropic-key"
```

Without `provider: anthropic`, this would fall back to OpenAI-compatible mode and lose Anthropic-specific capabilities. The same pattern works for other providers (`openai`, `google`, `xai`).

### Important Notes

- **Context window**: 200K+ tokens recommended
- **Output tokens**: 8K+ tokens minimum
- **Function calling**: Must support OpenAI-compatible function calling

**Testing Status:**
- Validated with OpenRouter (alternative SaaS provider)
- Not yet tested with self-hosted Ollama, vLLM, or LocalAI
- We need your help testing! Report results in [issue #193](https://github.com/vfarcic/dot-ai/issues/193)

**Notes:**
- For embeddings, use `localEmbeddings.enabled=true` (recommended) or set an OpenAI/Google/Bedrock API key. See [Embedding Provider Configuration](#embedding-provider-configuration).
- If model requirements are too high for your setup, please open an issue
- Configuration examples are based on common patterns but not yet validated

## MCP Server Integration

Extend dot-ai tools with capabilities from external [MCP servers](https://modelcontextprotocol.io/) running in your cluster. Instead of building custom integrations for each observability or infrastructure platform, dot-ai connects as an MCP client to discover and use tools from any compatible MCP server.

Any MCP server that supports HTTP transport can be connected — Prometheus, Jaeger, Grafana, Datadog, or any other server from the [MCP ecosystem](https://github.com/modelcontextprotocol/servers). The examples below use Prometheus, but the configuration pattern is the same for any server.

### How It Works

```text
┌──────────────────────────────────────────────────────────────┐
│                      Your Cluster                            │
│                                                              │
│  ┌─────────────┐     MCP Protocol     ┌──────────────────┐  │
│  │   dot-ai    │◄────────────────────►│  Prometheus MCP  │  │
│  │ (MCP Client)│                      │    Server        │  │
│  │             │                      └──────────────────┘  │
│  │  remediate  │     MCP Protocol     ┌──────────────────┐  │
│  │   operate   │◄────────────────────►│   Jaeger MCP     │  │
│  │    query    │                      │    Server        │  │
│  └─────────────┘                      └──────────────────┘  │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

1. You deploy MCP servers in your cluster (dot-ai does not manage their lifecycle)
2. You configure `mcpServers` in Helm values with each server's endpoint
3. dot-ai connects to each server at startup and discovers available tools
4. The `attachTo` field controls which dot-ai tools can use each server's tools
5. During AI analysis, tools from MCP servers are used alongside existing tools automatically

### Configuration

Add MCP servers to your Helm values:

```yaml
mcpServers:
  prometheus:
    enabled: true
    endpoint: "http://prometheus-mcp.monitoring.svc:8080/mcp"
    attachTo:
      - remediate
      - query
  jaeger:
    enabled: true
    endpoint: "http://jaeger-mcp.tracing.svc:3000/mcp"
    attachTo:
      - remediate
```

### Configuration Reference

Each entry under `mcpServers` has the following fields:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `enabled` | boolean | Yes | Whether to connect to this MCP server |
| `endpoint` | string | Yes | Full URL of the MCP server endpoint (must be reachable from dot-ai pod) |
| `attachTo` | string[] | Yes | Which dot-ai tools can use this server's tools. Valid values: `remediate`, `operate`, `query` |

### Tool Namespacing

Tools from MCP servers are automatically namespaced as `{server}__{tool}` to avoid collisions. For example, a Prometheus MCP server configured as `prometheus` with a tool named `execute_query` becomes `prometheus__execute_query` in dot-ai.

### Prometheus Example

This example shows how to integrate a Prometheus MCP server so that remediate and query can use Prometheus metrics during analysis.

**Prerequisites:**
- Prometheus running in your cluster (e.g., via `prometheus-community/prometheus` Helm chart)
- A Prometheus MCP server deployed and accessible (e.g., [pab1it0/prometheus-mcp-server](https://github.com/pab1it0/prometheus-mcp-server))

**Deploy the Prometheus MCP server** (example using a Kubernetes Deployment):

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: prometheus-mcp
  namespace: monitoring
spec:
  replicas: 1
  selector:
    matchLabels:
      app: prometheus-mcp
  template:
    metadata:
      labels:
        app: prometheus-mcp
    spec:
      containers:
      - name: prometheus-mcp
        image: ghcr.io/pab1it0/prometheus-mcp-server:latest
        ports:
        - containerPort: 8080
        env:
        - name: PROMETHEUS_URL
          value: "http://prometheus-server.monitoring.svc:80"
        - name: MCP_TRANSPORT
          value: "http"
        - name: PORT
          value: "8080"
---
apiVersion: v1
kind: Service
metadata:
  name: prometheus-mcp
  namespace: monitoring
spec:
  selector:
    app: prometheus-mcp
  ports:
  - port: 8080
    targetPort: 8080
```

**Configure dot-ai to connect:**

```yaml
mcpServers:
  prometheus:
    enabled: true
    endpoint: "http://prometheus-mcp.monitoring.svc:8080/mcp"
    attachTo:
      - remediate
      - query
```

Once configured, the remediate tool can correlate cluster events with Prometheus metrics (CPU/memory trends, error rates) for more accurate root cause analysis. The query tool can answer questions like "what's the memory usage trend for my-api?" using live Prometheus data.

### Verifying MCP Server Connections

After deployment, verify MCP server connections using the version/status tool:

```text
Show dot-ai status
```

The response includes an `mcpServers` section showing connected servers, their endpoints, attached operations, and discovered tool count. Use this to confirm servers connected successfully.

### Startup Behavior

- **No MCP servers configured** (default): dot-ai starts normally without MCP server augmentation.
- **MCP servers configured**: dot-ai connects to each enabled server at startup, discovers tools, and makes them available to the configured operations.
- **MCP server unreachable**: Startup **fails fast** with a clear error message. Configured MCP servers must be reachable — there is no background retry. Fix the endpoint or disable the server entry to proceed.

## GitOps Repository Host Allowlist

The `pushToGit` stage of the [recommend](../tools/recommend.md#option-gitops-deployment) tool takes its repository URL **from the caller**, and the server attaches **its own** Git credential (`DOT_AI_GIT_TOKEN`, or a GitHub App installation token) to whatever URL it is given. Without a check on the host, any caller allowed to run `recommend` could name a repository on a host they control and have the server's credential delivered there — and left behind in that clone's `.git/config`.

`gitops.allowedRepoHosts` is that check. It lists the repository hosts a client-supplied URL may name:

```yaml
# values.yaml
gitops:
  allowedRepoHosts:
    - github.com          # both defaults — setting the value replaces them,
    - www.github.com      # so re-list the ones you still need
    - gitlab.example.com  # add each additional host explicitly
```

Or as a flag on the [Step 3](#step-3-install-the-server) install command — add this line to it, alongside the `--set` values already there, rather than running it as a command of its own (a Helm command that omits your other values drops them):

```bash
  --set-json 'gitops.allowedRepoHosts=["github.com","www.github.com","gitlab.example.com"]' \
```

The list the server actually received is in the container's environment, which is the quickest way to confirm a value that only takes effect on restart:

```bash
kubectl get deployment dot-ai-mcp --namespace dot-ai \
  --output jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="DOT_AI_GITOPS_ALLOWED_REPO_HOSTS")].value}{"\n"}'
```

```text
github.com,www.github.com,gitlab.example.com
```

An empty line there is the deny-all case rather than "not configured" — see the unset-vs-empty table below.

> **This is not the RBAC gate.** [Authorization](authorization.md#git-push-direct-push-or-pull-request) decides *who* may push and *how* (direct push needs `apply`, pull request mode needs `execute`) — it protects your **cluster**. The allowlist decides *which hosts* the server will hand its Git credential to — it protects the **server's credential**. Both apply independently: a user with `apply` still cannot push to a host that is not listed, and listing a host grants no one permission to push.

### Matching Rules

| Rule | Consequence |
|------|-------------|
| The URL must be **`https://`**, whatever the host | `https:` is the only scheme that can carry the server's credential safely, so `http://github.com/org/repo.git`, `ssh://…`, `git://…` and the scp-style `github.com:org/repo.git` shorthand are all outside the allowlist even though the host is listed. Write the HTTPS clone URL. |
| Entries are **hostnames**, compared against the parsed host of the URL | `https://github.com@attacker.example/x.git` is checked as `attacker.example`, not `github.com` — a host cannot be smuggled in via userinfo |
| **Exact** match, **case-insensitive** | `GitHub.com` in the value matches `https://GITHUB.com/org/repo.git` |
| **No wildcards, no substring matching** | `github.com` does **not** cover `github.company.example`, `github.com.evil.example`, or any subdomain of a listed host — list every host your callers actually use. This is also why the default names `github.com` and `www.github.com` as two separate literal entries: neither one covers the other. |
| A `:port` suffix is accepted and **ignored**, on both sides | `gitlab.example.com:8443` in the value matches `https://gitlab.example.com/org/repo.git` and vice versa (the credential reaches the host whichever port answers) |
| A URL whose host cannot be parsed is **not** allowed | Unparseable remotes are refused rather than guessed at. `pushToGit` expects the HTTPS clone URL, as in the [recommend examples](../tools/recommend.md#option-gitops-deployment) |

**Unset vs. empty — the asymmetry is deliberate:**

| Value | Meaning |
|-------|---------|
| Not set (a deployment predating this value, or a server started outside the chart) | Falls back to the default, `["github.com", "www.github.com"]` — **not** "allow everything". An older deployment must not silently become wide open. |
| `allowedRepoHosts: []` | **Deny-all**, including `github.com` and `www.github.com`. An empty list is read as an explicit decision, never as "not configured". To allow a host, name it. |
| `gitops: null` — the key left in your values with nothing under it (`gitops:` on a line of its own, or `--set gitops=null`) | **Deny-all**, exactly like `[]`. Helm does not merge the chart default into an explicit null, so nothing is rendered and the server reads an empty allowlist. This is the one case where "I removed my setting" and "I emptied my setting" part ways: deleting the `gitops:` block **entirely** keeps the default `["github.com", "www.github.com"]`, and so does `gitops: {}`. |

### What the Allowlist Gates

The same value gates three different callers, with deliberately different consequences:

| Caller | Behavior on a host that is not listed |
|--------|----------------------------------------|
| `pushToGit` — **both** direct push and pull request mode | ❌ **Refused.** The request fails before any credential is minted, cloned with, or pushed with. |
| The per-request prompts override (`?repo=`) — see [Shared Prompt Library](../tools/prompts.md#the-server-credential-and-the-host-allowlist) | ⚠️ **Degraded, not refused.** The clone still happens, but **unauthenticated**: the server's credential is withheld. Public repositories are unaffected; a private one needs the `X-Dot-AI-Git-Token` request header. |
| The [remediate](../tools/remediate.md) tool's repository clone | ⚠️ **Degraded, not refused**, the same way. A public GitOps repository on any host keeps cloning; a **private** one on an unlisted host now fails to clone. Remediate has no per-request credential header, so adding the host is the only remedy. |

A URL that is not `https://` fails the same check, whatever host it names — but the consequence is only *mostly* the same. For `pushToGit` and for remediate it is identical: refused and cloned-unauthenticated respectively, on any non-`https://` scheme. For the prompts override, `http://` is the only non-`https://` scheme that reaches this decision and degrades; `ssh://`, `git://`, and `file://` are rejected with `HTTP 400` by input validation before the credential decision happens, so that caller sees a refusal rather than a degradation. See [Matching Rules](#matching-rules).

The prompts override has one more refusal that is **not** this allowlist and needs no configuration: a `?repo=` host that is a non-public **IP literal** (loopback, private, link-local such as `169.254.169.254`, and so on) is rejected with `HTTP 400` before anything is cloned, on either scheme and regardless of the `X-Dot-AI-Git-Token` header. It applies only to the caller-supplied URL — never to `DOT_AI_USER_PROMPTS_REPO` — and it classifies literals, not names. See [what the override fetch exposes](../tools/prompts.md#what-the-override-fetch-exposes).

**Not gated** — this needs no allowlist entry:

- **`DOT_AI_USER_PROMPTS_REPO`** — the operator's own prompts repository. Pointing it at a private GitLab, Gitea, or Forgejo works exactly as before; the URL is the operator's choice, not a caller's.

> **Why remediate is gated even though no client parameter names its repository.** The URL is chosen by the model, and the model's context includes the caller's free-text issue description and cluster objects a tenant may be able to write — so it is client-*influenced*, which is enough to hand the server's credential somewhere it should not go. Unlike a push, cloning happens during investigation, which has no approval step.

**If remediate stops cloning a private GitOps repository after upgrading**, check the host first: unlike the prompts override, this path does not explain the withheld credential. The clone is simply attempted unauthenticated, so what remediate reports is git's own failure, which names a credential or a missing repository but never the allowlist — for a private GitHub repository it reads:

```text
Error cloning repository: Cloning into '<clone-dir>'...
fatal: could not read Username for 'https://github.com': No such device or address
```

Add the host to `gitops.allowedRepoHosts` and retry. Public repositories are unaffected on any host.

### When a Push Is Refused

`pushToGit` names the host and the value to change:

```text
Repository host "gitlab.example.com" is not allowed. Currently allowed: github.com,
www.github.com. To allow it, add the host to the "gitops.allowedRepoHosts" Helm
value (default: github.com, www.github.com) and restart the server.
```

With `allowedRepoHosts: []`, the same message reports the empty list instead:

```text
Repository host "github.com" is not allowed. The allowlist is currently empty,
which allows no repository at all. To allow it, add the host to the
"gitops.allowedRepoHosts" Helm value (default: github.com, www.github.com) and
restart the server.
```

A **scheme** problem is reported separately, because changing the chart value would not fix it:

```text
Repository URL scheme "ssh://" is not allowed. Use an https:// URL: it is the only
scheme that can carry the server's git credential safely — http sends it in
cleartext, and ssh/git URLs would pass it as an SSH username.
```

The scp-style shorthand gets its own wording — `Repository URLs must be written in full, not in the scp-style "host:path" shorthand`, followed by the same `https://` guidance.

Adding a host takes effect on server restart (it is container configuration, so a Helm upgrade that changes the value rolls the pod).

**Allowlisting a host does not enable automatic pull requests there.** Automatic PR creation still supports only GitHub remotes on `github.com`, in `<owner>/<repo>` form. Against any other host **you have allowlisted**, `pullRequest: true` clones, commits and pushes the branch as usual, and only then reports `pushed_without_pr` — you open the PR/MR manually. A host you have *not* allowlisted never reaches that point: the request is [refused](#when-a-push-is-refused) before anything is cloned or pushed, so no branch lands on the remote and the status is never `pushed_without_pr`. The same holds for a URL that is not `https://`, whatever host it names. See [Option: GitOps Pull Request](../tools/recommend.md#option-gitops-pull-request).

**Upgrading from a release before this value existed?** Pushing to a GitLab, Bitbucket, or self-hosted remote stops working until you add its host. See [Upgrading: Pushing to a Non-GitHub Host Now Requires an Allowlist Entry](authorization.md#upgrading-pushing-to-a-non-github-host-now-requires-an-allowlist-entry).

## Internal Service Access

The chart deploys the **agentic-tools plugin** next to the server. The server calls the plugin to run Kubernetes tools (kubectl, Helm, shell commands for remediation), and the plugin runs them with the dot-ai ServiceAccount. Two defaults make sure only the dot-ai server can call it. Neither needs any configuration.

### Plugin Caller Authentication

The server presents a short-lived ServiceAccount token to the plugin on every call, and the plugin verifies it with a Kubernetes `TokenReview` before running anything:

- The token is a [projected ServiceAccount token](https://kubernetes.io/docs/tasks/configure-pod-container/configure-service-account/#launch-a-pod-using-service-account-token-projection) minted for the audience `dot-ai-agentic-tools`. The kubelet rotates it, and the Kubernetes API server does not accept it, so it is useless for anything except calling the plugin.
- The plugin accepts only the dot-ai server's ServiceAccount. Requests without a token, with a token for another ServiceAccount, or with a pod's ordinary API token get `HTTP 401`.
- The plugin remembers a verified token for up to 60 seconds, and never past the token's own expiry, so it doesn't call the Kubernetes API on every request. A token it hasn't verified recently has to be checked again. If the Kubernetes API can't be reached for that check, the plugin refuses the request (`HTTP 503`) rather than serving it.
- `/health` and `/ready` stay open for probes.

No secret is generated, so this works the same with `helm install`, Argo CD and Flux.

> **Pinned server image?** The token is sent by servers from this release on. If you override `image.tag` to keep an older server while upgrading the chart, the older server sends no token and the plugin rejects its calls (`HTTP 401` in the plugin logs, plugin tools missing in the server). Upgrade the server image together with the chart, or set `plugins.agentic-tools.auth.enabled: false` until you do.

If `plugins.agentic-tools.endpoint` points the server at a plugin you deploy yourself, the server does not send it the token.

The plugin needs one permission for this: `create` on `tokenreviews`. That permission only reports who a token belongs to; it grants no access to cluster resources. The chart grants it in a separate `ClusterRole`, **including to a ServiceAccount you bring yourself** (`serviceAccount.create: false`), so a custom ServiceAccount needs no changes:

```bash
$ helm template dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
    --namespace dot-ai \
    --set secrets.auth.token=t --set secrets.anthropic.apiKey=k \
    --set serviceAccount.create=false --set serviceAccount.name=my-readonly-sa \
  | grep -A4 "^subjects:"
subjects:
- kind: ServiceAccount
  name: my-readonly-sa
  namespace: dot-ai
```

To see what the plugin is configured to accept:

```bash
$ helm template dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
    --namespace dot-ai \
    --set secrets.auth.token=t --set secrets.anthropic.apiKey=k \
  | grep -A1 DOT_AI_PLUGIN_AUTH
        - name: DOT_AI_PLUGIN_AUTH_ENABLED
          value: "true"
        - name: DOT_AI_PLUGIN_AUTH_AUDIENCE
          value: "dot-ai-agentic-tools"
        - name: DOT_AI_PLUGIN_AUTH_ALLOWED_USERNAMES
          value: "system:serviceaccount:dot-ai:dot-ai-mcp"
```

Turn it off only if you protect the plugin some other way. With it off, any pod that can reach the plugin's Service can run tools with the dot-ai ServiceAccount:

```yaml
plugins:
  agentic-tools:
    auth:
      enabled: false
```

### NetworkPolicies

The chart also ships NetworkPolicies that restrict **ingress** (egress is untouched). They only take effect if your cluster's network plugin enforces NetworkPolicy.

| Value | Default | Allows in |
|-------|---------|-----------|
| `networkPolicy.plugin.enabled` | ✅ `true` | The agentic-tools plugin accepts connections only from the dot-ai server pods. Nothing else calls the plugin. |
| `networkPolicy.dataServices.enabled` | ❌ `false` | The bundled Qdrant (`qdrant.enabled`) and local embeddings (`localEmbeddings.enabled`) accept connections only from the dot-ai server, the agentic-tools plugin and their own peers. |

`dataServices` is opt-in because other workloads, such as backup jobs or dashboards, may call Qdrant directly. If nothing outside dot-ai uses them, turn it on:

```yaml
networkPolicy:
  dataServices:
    enabled: true
```

## TLS Configuration

HTTPS is required for OAuth authentication (`dex.enabled: true`). If you only use static token authentication, HTTPS is optional.

### Ingress-Level TLS (cert-manager)

To terminate TLS at the Ingress (requires [cert-manager](https://cert-manager.io/) with a ClusterIssuer):

```yaml
ingress:
  tls:
    enabled: true
    clusterIssuer: letsencrypt  # Your ClusterIssuer name
```

Then update your `.mcp.json` URL to use `https://`.

### Reverse Proxy / External TLS Termination

If TLS terminates upstream (Traefik, nginx, cloud load balancer), leave `ingress.tls.enabled: false` and set the external URLs explicitly:

```yaml
externalUrl: "https://dot-ai.example.com"
dex:
  enabled: true
  externalUrl: "https://dex.dot-ai.example.com"
```

## Web UI Visualization

Enable rich visualizations of query results by connecting to a [DevOps AI Web UI](https://github.com/vfarcic/dot-ai-ui) instance.

When configured, the query tool includes a `visualizationUrl` field in responses that opens interactive visualizations (resource topology, relationships, health status) in your browser.

### Configuration

Add the Web UI base URL to your Helm values:

```yaml
webUI:
  baseUrl: "https://dot-ai-ui.example.com"  # Your Web UI instance URL
```

Or via `--set`:

```bash
helm install dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
  --set webUI.baseUrl="https://dot-ai-ui.example.com" \
  # ... other settings
```

### Feature Toggle Behavior

- **Not configured** (default): Query responses contain only text summaries. No `visualizationUrl` field is included.
- **Configured**: Query responses include a `visualizationUrl` field (format: `{baseUrl}/v/{sessionId}`) that opens the visualization in the Web UI.

### Example Query Response

When `webUI.baseUrl` is configured, query responses include:

```text
**View visualization**: https://dot-ai-ui.example.com/v/abc123-session-id
```

This URL opens an interactive visualization of the query results in the Web UI.

## Gateway API (Alternative to Ingress)

For Kubernetes 1.26+, you can use **Gateway API v1** for advanced traffic management with role-oriented design (platform teams manage Gateways, app teams create routes).

### When to Use

**Use Gateway API when:**
- Running Kubernetes 1.26+ with Gateway API support
- Need advanced routing (weighted traffic, header-based routing)
- Prefer separation of infrastructure and application concerns

**Use Ingress when:**
- Running Kubernetes < 1.26
- Simpler requirements met by Ingress features

### Prerequisites

- Kubernetes 1.26+ cluster
- Gateway API CRDs installed: `kubectl apply -f https://github.com/kubernetes-sigs/gateway-api/releases/download/v1.4.1/standard-install.yaml`
- Gateway controller running (Istio, Envoy Gateway, Kong, etc.)
- Existing Gateway resource created by platform team (reference pattern)

### Quick Start (Reference Pattern - RECOMMENDED)

Reference an existing platform-managed Gateway:

```bash
helm install dot-ai-mcp oci://ghcr.io/vfarcic/dot-ai/charts/dot-ai:$DOT_AI_VERSION \
  --set secrets.anthropic.apiKey="$ANTHROPIC_API_KEY" \
  --set secrets.auth.token="$DOT_AI_AUTH_TOKEN" \
  --set localEmbeddings.enabled=true \
  --set ingress.enabled=false \
  --set gateway.name="cluster-gateway" \
  --set gateway.namespace="gateway-system" \
  --namespace dot-ai \
  --wait
```

### Configuration Reference

```yaml
# Reference pattern (RECOMMENDED)
gateway:
  name: "cluster-gateway"           # Existing Gateway name
  namespace: "gateway-system"       # Gateway namespace (optional)
  timeouts:
    request: "3600s"                # SSE streaming timeout
    backendRequest: "3600s"

# Creation pattern (development/testing only)
gateway:
  create: true                      # Create Gateway (NOT for production)
  className: "istio"                # GatewayClass name
```

### Complete Guide

See **[Gateway API Deployment Guide](gateway-api.md)** for:
- Platform team Gateway setup (HTTP and HTTPS)
- Application team deployment steps
- Cross-namespace access (ReferenceGrant)
- Development/testing creation pattern
- Troubleshooting and verification
- Migration from Ingress

## Next Steps

Once the server is running:

### 1. Configure Authentication & Authorization
- **[Authentication](authentication.md)** — Understand static token vs OAuth, enable Dex for per-user identity, or connect your identity provider
- **[Authorization (RBAC)](authorization.md)** — Control what each user can do with per-user and per-group permissions (requires OAuth)

### 2. Explore Tools
- **[Tools Overview](../tools/overview.md)** — Complete guide to all available tools, how they work together, and recommended usage flow

### 3. Enable Observability (Optional)
- **[Observability Guide](../operations/observability.md)** — Distributed tracing with OpenTelemetry for debugging workflows, measuring AI performance, and monitoring Kubernetes operations

### 4. Connect MCP Servers (Optional)
- **[MCP Server Integration](#mcp-server-integration)** — Augment dot-ai tools with capabilities from external MCP servers (Prometheus, Jaeger, etc.)

### 5. Production Considerations
- Consider backup strategies for vector database content (organizational patterns and capabilities)
- Review [TLS Configuration](#tls-configuration) for HTTPS

## Support

- **Bug Reports**: [GitHub Issues](https://github.com/vfarcic/dot-ai/issues)
