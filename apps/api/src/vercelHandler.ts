import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';

export function createVercelHandler(getApp: () => Promise<FastifyInstance>) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const requestUrl = new URL(request.url ?? '/', 'http://vercel.local');
    const apiPath = requestUrl.searchParams.get('__twotune_path');
    if (apiPath !== null) {
      requestUrl.searchParams.delete('__twotune_path');
      request.url = `/api/${apiPath.replace(/^\/+/, '')}${requestUrl.search}`;
    }

    const app = await getApp();
    app.server.emit('request', request, response);
  };
}
