{{/*
Expand the name of the chart.
*/}}
{{- define "dot-ai.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
We truncate at 63 chars because some Kubernetes name fields are limited to this (by the DNS naming spec).
If release name contains chart name it will be used as a full name.
*/}}
{{- define "dot-ai.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Create chart name and version as used by the chart label.
*/}}
{{- define "dot-ai.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "dot-ai.labels" -}}
helm.sh/chart: {{ include "dot-ai.chart" . }}
{{ include "dot-ai.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{/*
Selector labels
*/}}
{{- define "dot-ai.selectorLabels" -}}
app.kubernetes.io/name: {{ include "dot-ai.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Create the name of the service account to use
*/}}
{{- define "dot-ai.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "dot-ai.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Merge global annotations with resource-specific annotations.
Resource-specific annotations take precedence over global annotations.
Usage: include "dot-ai.annotations" (dict "global" .Values.annotations "local" .Values.ingress.annotations)
*/}}
{{- define "dot-ai.annotations" -}}
{{- $global := .global | default dict -}}
{{- $local := .local | default dict -}}
{{- $merged := merge (deepCopy $local) $global -}}
{{- if $merged -}}
{{- toYaml $merged -}}
{{- end -}}
{{- end -}}

{{/*
Build DOT_AI_PLUGINS_CONFIG JSON from enabled plugins.
Supports two modes:
  - Deployed: image + port → auto-generates endpoint URL
  - External: endpoint → uses provided URL
*/}}
{{/*
Dex external host — derived from the main ingress/gateway host.
Prepends "dex." to the main host (e.g., dot-ai.example.com → dex.dot-ai.example.com).
*/}}
{{- define "dot-ai.dexExternalHost" -}}
{{- $host := "" -}}
{{- if .Values.ingress.enabled -}}
  {{- $host = .Values.ingress.host -}}
{{- else if .Values.gateway.listeners.https.hostname -}}
  {{- $host = .Values.gateway.listeners.https.hostname -}}
{{- else if .Values.gateway.listeners.http.hostname -}}
  {{- $host = .Values.gateway.listeners.http.hostname -}}
{{- end -}}
{{- if $host -}}
dex.{{ $host }}
{{- end -}}
{{- end -}}

{{/*
Dex external URL — full URL including scheme and optional port.
Used as the Dex issuer URL and for browser redirects.
*/}}
{{- define "dot-ai.dexExternalUrl" -}}
{{- if .Values.dex.externalUrl -}}
{{ .Values.dex.externalUrl }}
{{- else -}}
{{- $host := include "dot-ai.dexExternalHost" . -}}
{{- if $host -}}
{{- if or .Values.ingress.tls.enabled .Values.gateway.listeners.https.hostname -}}
https://{{ $host }}
{{- else -}}
http://{{ $host }}
{{- end -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{/*
dot-ai external URL — full URL of the main MCP server.
Used for OAuth callback redirect URI.
*/}}
{{- define "dot-ai.externalUrl" -}}
{{- if .Values.externalUrl -}}
{{ .Values.externalUrl }}
{{- else if .Values.ingress.enabled -}}
  {{- if .Values.ingress.tls.enabled -}}
https://{{ .Values.ingress.host }}
  {{- else -}}
http://{{ .Values.ingress.host }}
  {{- end -}}
{{- else if .Values.gateway.listeners.https.hostname -}}
https://{{ .Values.gateway.listeners.https.hostname }}
{{- else if .Values.gateway.listeners.http.hostname -}}
http://{{ .Values.gateway.listeners.http.hostname }}
{{- end -}}
{{- end -}}

{{/*
Dex in-cluster token endpoint — for server-to-server token exchange.
The MCP server pod uses this URL (not the external one) to talk to Dex.
*/}}
{{- define "dot-ai.dexTokenEndpoint" -}}
http://{{ .Release.Name }}-dex.{{ .Release.Namespace }}.svc.cluster.local:5556/token
{{- end -}}

{{/*
Dex in-cluster gRPC endpoint — for user management via Dex gRPC API (PRD #380 Task 2.5).
*/}}
{{- define "dot-ai.dexGrpcEndpoint" -}}
{{ .Release.Name }}-dex.{{ .Release.Namespace }}.svc.cluster.local:5557
{{- end -}}

{{/*
MCP Servers Configuration (PRD #358, PRD #414)
Generates JSON array of MCP server configs for discovery by dot-ai.
Each entry includes: name, endpoint, attachTo, and optional auth with env var names.
Auth credentials are injected as env vars from K8s Secrets (not stored in ConfigMap).
*/}}
{{- define "dot-ai.mcpServersConfig" -}}
{{- $servers := list -}}
{{- range $name, $config := .Values.mcpServers -}}
{{- if $config.enabled -}}
{{- if not $config.endpoint -}}
{{- fail (printf "mcpServers.%s is enabled but has no endpoint configured" $name) -}}
{{- end -}}
{{- $server := dict "name" $name "endpoint" $config.endpoint "attachTo" $config.attachTo -}}
{{- $upperName := $name | upper | replace "-" "_" -}}
{{- if $config.auth -}}
{{- $auth := dict -}}
{{- if $config.auth.token -}}
{{- $_ := set $auth "tokenEnvVar" (printf "MCP_AUTH_%s" $upperName) -}}
{{- end -}}
{{- if $config.auth.headers -}}
{{- $_ := set $auth "headersEnvVar" (printf "MCP_HEADERS_%s" $upperName) -}}
{{- end -}}
{{- if $config.auth.oauth -}}
{{- $oauth := dict "clientId" $config.auth.oauth.clientId "clientSecretEnvVar" (printf "MCP_OAUTH_SECRET_%s" $upperName) -}}
{{- if $config.auth.oauth.scope -}}
{{- $_ := set $oauth "scope" $config.auth.oauth.scope -}}
{{- end -}}
{{- $_ := set $auth "oauth" $oauth -}}
{{- end -}}
{{- if $auth -}}
{{- $server = merge $server (dict "auth" $auth) -}}
{{- end -}}
{{- end -}}
{{- $servers = append $servers $server -}}
{{- end -}}
{{- end -}}
{{- $servers | toJson -}}
{{- end -}}

{{- define "dot-ai.pluginsConfig" -}}
{{- $plugins := list -}}
{{- range $name, $config := .Values.plugins -}}
{{- if $config.enabled -}}
{{- $endpoint := "" -}}
{{- if $config.endpoint -}}
{{- $endpoint = $config.endpoint -}}
{{- else if $config.image -}}
{{- $port := required (printf "plugins.%s.port is required when image is set" $name) $config.port -}}
{{- $endpoint = printf "http://%s-%s:%d" $.Release.Name $name (int $port) -}}
{{- else -}}
{{- fail (printf "plugins.%s is enabled but has neither endpoint nor image configured" $name) -}}
{{- end -}}
{{- if $endpoint -}}
{{- $plugin := dict "name" $name "url" $endpoint -}}
{{- if and (eq $name "agentic-tools") (include "dot-ai.pluginAuthTokenAttached" $) -}}
{{- $_ := set $plugin "authTokenFile" (include "dot-ai.pluginAuthTokenFile" $) -}}
{{- end -}}
{{- $plugins = append $plugins $plugin -}}
{{- end -}}
{{- end -}}
{{- end -}}
{{- $plugins | toJson -}}
{{- end -}}

{{/*
agentic-tools caller authentication (plugins.agentic-tools.auth.enabled).
Renders "true" when the chart deploys the plugin and auth is on, else empty.
Nil-safe so that a values file without the auth key does not break the render.
*/}}
{{- define "dot-ai.pluginAuthEnabled" -}}
{{- $config := index .Values.plugins "agentic-tools" | default dict -}}
{{- if and $config.enabled $config.image ((($config).auth).enabled) -}}
true
{{- end -}}
{{- end -}}

{{/*
Whether the server sends its token to the agentic-tools plugin. Only to the
chart-deployed plugin at its generated in-cluster URL: when plugins.agentic-tools.endpoint
points somewhere else, the token is not sent there (the chart-deployed plugin,
if any, still enforces auth).
*/}}
{{- define "dot-ai.pluginAuthTokenAttached" -}}
{{- $config := index .Values.plugins "agentic-tools" | default dict -}}
{{- if and (include "dot-ai.pluginAuthEnabled" .) (not $config.endpoint) -}}
true
{{- end -}}
{{- end -}}

{{/* The Qdrant subchart's pod name label (its qdrant.name helper honours nameOverride). */}}
{{- define "dot-ai.qdrantName" -}}
{{- (.Values.qdrant).nameOverride | default "qdrant" | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{/* Audience of the token the server sends to the agentic-tools plugin. */}}
{{- define "dot-ai.pluginAuthAudience" -}}
dot-ai-agentic-tools
{{- end -}}

{{/* Where the server's projected token for the plugin is mounted. */}}
{{- define "dot-ai.pluginAuthTokenDir" -}}
/var/run/secrets/dot-ai/agentic-tools
{{- end -}}

{{- define "dot-ai.pluginAuthTokenFile" -}}
{{ include "dot-ai.pluginAuthTokenDir" . }}/token
{{- end -}}
