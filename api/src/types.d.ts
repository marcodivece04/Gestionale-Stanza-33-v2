import '@fastify/jwt';
import type { FastifyReply, FastifyRequest } from 'fastify';
import 'fastify';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: number; email: string; role?: string };
    user: { sub: number; email: string; role?: string };
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

declare module 'pdf-parse';
declare module 'mailparser';
