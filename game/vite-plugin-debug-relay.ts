// The graph debugger's relay on the game's dev server (docs/phase5-plan.md E2, docs/game-runtime.md "Graph debugger"):
//   game  --HMR socket `elementals:debug`-->  relay  --GET /__debug/stream (server-sent events)-->  editors
//   editors  --POST /__debug/command (JSON)-->  relay  --HMR socket `elementals:debug-cmd`-->  game
// The editor runs on another port, so the endpoints allow any origin (the dev server only listens on localhost).
import type { Plugin } from 'vite';
import { createDebugRelay } from './src/events/debugRelayCore';

export function debugRelay(): Plugin {
  return {
    name: 'elementals-debug-relay',
    apply: 'serve',
    configureServer(server) {
      const relay = createDebugRelay((cmd) => server.ws.send('elementals:debug-cmd', cmd));
      server.ws.on('elementals:debug', (data) => relay.fromGame(data));
      server.middlewares.use('/__debug', (req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          return res.end();
        }
        const path = (req.url ?? '').split('?')[0];
        if (req.method === 'GET' && path === '/stream') {
          res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
          res.write(': connected\n\n');
          const stop = relay.listen((data) => res.write(`data: ${JSON.stringify(data)}\n\n`));
          const ping = setInterval(() => res.write(': ping\n\n'), 15000);
          req.on('close', () => {
            clearInterval(ping);
            stop();
          });
          return;
        }
        if (req.method === 'POST' && path === '/command') {
          let body = '';
          req.on('data', (chunk) => (body += chunk));
          req.on('end', () => {
            let ok = false;
            try {
              ok = relay.fromEditor(JSON.parse(body));
            } catch {
              ok = false;
            }
            res.statusCode = ok ? 204 : 400;
            res.end();
          });
          return;
        }
        next();
      });
    },
  };
}
