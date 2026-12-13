import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';

export function createVercelHandler(getApp: () => Promise<FastifyInstance>) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const app = await getApp();
    app.server.emit('request', request, response);
  };
}
