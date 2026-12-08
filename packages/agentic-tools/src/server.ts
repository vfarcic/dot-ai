/**
 * Agentic Tools Plugin - request handling
 *
 * Kept apart from index.ts (which only starts the server) so tests can drive
 * the real handler.
 */

import { IncomingMessage, ServerResponse } from 'node:http';
import { handleDescribe } from './hooks/describe';
import { handleInvoke } from './hooks/invoke';
import { ExecuteRequest } from './types';
import { RequestAuthenticator } from './auth';

/**
 * Parse JSON body from request
 */
async function parseBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks).toString('utf8');
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(new Error('Invalid JSON body', { cause: error }));
      }
    });
    req.on('error', reject);
  });
}

/**
 * Send JSON response
 */
function sendJson(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

/**
 * Send error response
 */
function sendError(res: ServerResponse, status: number, message: string): void {
  sendJson(res, status, { error: message });
}

/**
 * Handle POST /execute requests
 */
async function handleExecute(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  let body: ExecuteRequest;

  try {
    body = (await parseBody(req)) as ExecuteRequest;
  } catch {
    sendError(res, 400, 'Invalid JSON body');
    return;
  }

  if (!body.hook) {
    sendError(res, 400, 'Missing required field: hook');
    return;
  }

  switch (body.hook) {
    case 'describe': {
      const response = handleDescribe();
      sendJson(res, 200, response);
      break;
    }

    case 'invoke': {
      if (!body.payload) {
        sendError(res, 400, 'Missing required field: payload');
        return;
      }
      if (!body.payload.tool) {
        sendError(res, 400, 'Missing required field: payload.tool');
        return;
      }

      const sessionId = body.sessionId || 'anonymous';
      const response = await handleInvoke(sessionId, {
        tool: body.payload.tool,
        args: body.payload.args || {},
        state: body.payload.state || {},
      });
      sendJson(res, 200, response);
      break;
    }

    default:
      sendError(res, 400, `Unknown hook: ${body.hook}`);
  }
}

/**
 * Main request handler
 */
export function createRequestHandler(
  authenticator: RequestAuthenticator
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    const { method, url } = req;

    // Health check endpoint
    if (method === 'GET' && url === '/health') {
      sendJson(res, 200, { status: 'ok' });
      return;
    }

    // Readiness check endpoint
    if (method === 'GET' && url === '/ready') {
      sendJson(res, 200, { status: 'ready' });
      return;
    }

    // Main execute endpoint. Authenticate before reading the body: the hooks
    // run tools with the plugin's ServiceAccount, so only the dot-ai server may call them.
    if (method === 'POST' && url === '/execute') {
      const auth = await authenticator.authenticate(req.headers.authorization);
      if (!auth.ok) {
        sendError(res, auth.status, auth.message);
        return;
      }
      await handleExecute(req, res);
      return;
    }

    // 404 for everything else
    sendError(res, 404, 'Not found');
  };
}
