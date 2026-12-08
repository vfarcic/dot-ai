#!/usr/bin/env node
/**
 * Agentic Tools Plugin - HTTP Server
 *
 * Exposes kubectl and other agentic tools via HTTP interface.
 * dot-ai discovers tools via POST /execute {hook: "describe"}
 * dot-ai invokes tools via POST /execute {hook: "invoke", ...}
 */

import { createServer } from 'node:http';
import { createRequestHandler } from './server';
import {
  RequestAuthenticator,
  createInClusterTokenReviewer,
  loadAuthConfig,
} from './auth';

const PORT = parseInt(process.env.PORT || '8080', 10);
const HOST = process.env.HOST || '0.0.0.0';

const authenticator = new RequestAuthenticator(
  loadAuthConfig(),
  createInClusterTokenReviewer()
);
if (!authenticator.enabled) {
  console.warn(
    "WARNING: caller authentication is disabled; any client that can reach this port can run tools with this pod's ServiceAccount. Enable it with the Helm value plugins.agentic-tools.auth.enabled."
  );
}
const handleRequest = createRequestHandler(authenticator);

/**
 * Create and start the HTTP server
 */
const server = createServer((req, res) => {
  handleRequest(req, res).catch(error => {
    console.error('Unhandled error:', error);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
    }
    res.end(JSON.stringify({ error: 'Internal server error' }));
  });
});

server.listen(PORT, HOST, () => {
  console.log(`agentic-tools plugin listening on ${HOST}:${PORT}`);
  console.log('Endpoints:');
  console.log('  GET  /health  - Health check');
  console.log('  GET  /ready   - Readiness check');
  console.log('  POST /execute - Hook dispatcher (describe, invoke)');
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('Received SIGTERM, shutting down...');
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('Received SIGINT, shutting down...');
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
