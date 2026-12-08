/**
 * Caller authentication for POST /execute.
 *
 * The plugin runs under a ServiceAccount that can change cluster state, so the
 * hook dispatcher must only answer the dot-ai server. The server sends a
 * projected ServiceAccount token minted for this plugin's audience; the plugin
 * validates it with a Kubernetes TokenReview and accepts only the usernames it
 * was configured with (the dot-ai server's ServiceAccount).
 *
 * The audience matters: a token with the plugin's audience is not accepted by
 * the Kubernetes API server, and the API server's own tokens (the ones every
 * pod has mounted by default) are rejected here because the review is scoped
 * to the plugin's audience.
 *
 * Configuration comes from the Helm chart (`plugins.agentic-tools.auth.enabled`):
 *   DOT_AI_PLUGIN_AUTH_ENABLED            "true" to enforce
 *   DOT_AI_PLUGIN_AUTH_AUDIENCE           token audience to require
 *   DOT_AI_PLUGIN_AUTH_ALLOWED_USERNAMES  comma-separated ServiceAccount usernames
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';

export interface AuthConfig {
  enabled: boolean;
  audience: string;
  allowedUsernames: string[];
}

export interface TokenReviewResult {
  authenticated: boolean;
  username?: string;
  audiences?: string[];
}

/** Validates a bearer token for an audience. Throws when the review itself cannot be done. */
export type TokenReviewer = (
  token: string,
  audience: string
) => Promise<TokenReviewResult>;

export type AuthOutcome =
  | { ok: true }
  | { ok: false; status: 401 | 503; message: string };

const POSITIVE_TTL_MS = 60_000;
const NEGATIVE_TTL_MS = 10_000;
const MAX_CACHE_ENTRIES = 1000;

/**
 * Read the auth configuration from the environment.
 * Throws when enforcement is on but the settings it needs are missing, so a
 * misconfigured plugin fails at startup instead of accepting or rejecting everything.
 */
export function loadAuthConfig(
  env: NodeJS.ProcessEnv = process.env
): AuthConfig {
  const enabled = env.DOT_AI_PLUGIN_AUTH_ENABLED === 'true';
  const audience = (env.DOT_AI_PLUGIN_AUTH_AUDIENCE || '').trim();
  const allowedUsernames = (env.DOT_AI_PLUGIN_AUTH_ALLOWED_USERNAMES || '')
    .split(',')
    .map(u => u.trim())
    .filter(Boolean);

  if (enabled && !audience) {
    throw new Error(
      'DOT_AI_PLUGIN_AUTH_ENABLED is true but DOT_AI_PLUGIN_AUTH_AUDIENCE is not set'
    );
  }
  if (enabled && allowedUsernames.length === 0) {
    throw new Error(
      'DOT_AI_PLUGIN_AUTH_ENABLED is true but DOT_AI_PLUGIN_AUTH_ALLOWED_USERNAMES is not set'
    );
  }

  return { enabled, audience, allowedUsernames };
}

/**
 * Extract the token from an `Authorization: Bearer <token>` header.
 */
export function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match ? match[1] : null;
}

export class RequestAuthenticator {
  private readonly cache = new Map<
    string,
    { ok: boolean; expiresAt: number }
  >();

  constructor(
    private readonly config: AuthConfig,
    private readonly reviewer: TokenReviewer,
    private readonly now: () => number = Date.now
  ) {}

  get enabled(): boolean {
    return this.config.enabled;
  }

  async authenticate(
    authorizationHeader: string | undefined
  ): Promise<AuthOutcome> {
    if (!this.config.enabled) {
      return { ok: true };
    }

    const token = extractBearerToken(authorizationHeader);
    if (!token) {
      return { ok: false, status: 401, message: 'Missing bearer token' };
    }
    // A ServiceAccount token is a JWT; anything else cannot pass the review,
    // so reject it without spending an API call on it.
    if (token.split('.').length !== 3) {
      return { ok: false, status: 401, message: 'Invalid bearer token' };
    }

    const key = createHash('sha256').update(token).digest('hex');
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > this.now()) {
      return cached.ok
        ? { ok: true }
        : { ok: false, status: 401, message: 'Unauthorized' };
    }

    let review: TokenReviewResult;
    try {
      review = await this.reviewer(token, this.config.audience);
    } catch (error) {
      // Fail closed: if the token cannot be checked, the request is not served.
      console.error(
        'Plugin auth: TokenReview failed:',
        error instanceof Error ? error.message : String(error)
      );
      return {
        ok: false,
        status: 503,
        message: 'Unable to verify caller identity',
      };
    }

    const ok =
      review.authenticated === true &&
      typeof review.username === 'string' &&
      this.config.allowedUsernames.includes(review.username) &&
      (review.audiences ?? []).includes(this.config.audience);

    this.remember(key, ok, ok ? jwtExpiryMs(token) : undefined);
    return ok
      ? { ok: true }
      : { ok: false, status: 401, message: 'Unauthorized' };
  }

  /**
   * Cache a review result. An accepted token is never cached past its own
   * `exp`, so the cache cannot keep serving a token the API server would
   * now reject as expired.
   */
  private remember(key: string, ok: boolean, tokenExpiresAtMs?: number): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      // Map preserves insertion order: drop the oldest entry.
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    let expiresAt = this.now() + (ok ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS);
    if (tokenExpiresAtMs !== undefined) {
      expiresAt = Math.min(expiresAt, tokenExpiresAtMs);
    }
    this.cache.set(key, { ok, expiresAt });
  }
}

/**
 * Read `exp` (in ms) from a JWT's payload without verifying it. Only used to
 * shorten how long an already-verified token stays cached, never to accept one.
 * Returns 0 (cache nothing) when the payload carries no readable `exp`.
 */
export function jwtExpiryMs(token: string): number {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString('utf8')
    ) as { exp?: unknown };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

const SA_DIR = '/var/run/secrets/kubernetes.io/serviceaccount';

/**
 * TokenReviewer that calls the Kubernetes API with the pod's own
 * ServiceAccount credentials. The token file is re-read on every call because
 * the kubelet rotates it.
 */
export function createInClusterTokenReviewer(timeoutMs = 5000): TokenReviewer {
  return (token, audience) =>
    new Promise((resolve, reject) => {
      const host = process.env.KUBERNETES_SERVICE_HOST;
      const port = process.env.KUBERNETES_SERVICE_PORT || '443';
      if (!host) {
        reject(
          new Error(
            'KUBERNETES_SERVICE_HOST is not set (not running in a cluster)'
          )
        );
        return;
      }

      let ownToken: string;
      let ca: Buffer;
      try {
        ownToken = readFileSync(`${SA_DIR}/token`, 'utf8').trim();
        ca = readFileSync(`${SA_DIR}/ca.crt`);
      } catch (error) {
        reject(
          new Error(
            `Cannot read ServiceAccount credentials: ${error instanceof Error ? error.message : String(error)}`
          )
        );
        return;
      }

      const body = JSON.stringify({
        apiVersion: 'authentication.k8s.io/v1',
        kind: 'TokenReview',
        spec: { token, audiences: [audience] },
      });

      const req = httpsRequest(
        {
          host,
          port,
          method: 'POST',
          path: '/apis/authentication.k8s.io/v1/tokenreviews',
          ca,
          headers: {
            Authorization: `Bearer ${ownToken}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
          },
          timeout: timeoutMs,
        },
        res => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            if (
              !res.statusCode ||
              res.statusCode < 200 ||
              res.statusCode >= 300
            ) {
              reject(
                new Error(
                  `TokenReview returned HTTP ${res.statusCode}: ${text.slice(0, 200)}`
                )
              );
              return;
            }
            try {
              const parsed = JSON.parse(text) as {
                status?: {
                  authenticated?: boolean;
                  user?: { username?: string };
                  audiences?: string[];
                };
              };
              resolve({
                authenticated: parsed.status?.authenticated === true,
                username: parsed.status?.user?.username,
                audiences: parsed.status?.audiences,
              });
            } catch (error) {
              reject(
                new Error('Invalid TokenReview response', { cause: error })
              );
            }
          });
          res.on('error', reject);
        }
      );
      req.on('timeout', () =>
        req.destroy(new Error('TokenReview request timed out'))
      );
      req.on('error', reject);
      req.end(body);
    });
}
