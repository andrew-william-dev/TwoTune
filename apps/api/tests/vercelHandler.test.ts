import { once } from 'node:events';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { createVercelHandler } from '../src/vercelHandler.js';

describe('Vercel API handler', () => {
  it('dispatches API requests through the shared Fastify app', async () => {
    const app = Fastify({ logger: false });
    app.get('/api/health', async () => ({ status: 'ok' }));
    app.get('/api/auth/me', async () => ({ route: 'auth/me' }));
    app.post('/api/echo', async (request) => request.body);
    await app.ready();

    const server = createServer(createVercelHandler(async () => app));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address() as AddressInfo;

    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ status: 'ok' });

      const nested = await fetch(
        `http://127.0.0.1:${address.port}/api?__twotune_path=auth%2Fme&check=1`,
      );
      expect(nested.status).toBe(200);
      await expect(nested.json()).resolves.toEqual({ route: 'auth/me' });

      const echoed = await fetch(`http://127.0.0.1:${address.port}/api/echo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'works' }),
      });
      await expect(echoed.json()).resolves.toEqual({ message: 'works' });
    } finally {
      server.close();
      await once(server, 'close');
      await app.close();
    }
  });
});
