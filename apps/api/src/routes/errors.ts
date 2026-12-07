import type { FastifyReply } from 'fastify';

/** Every error has this shape; `message` is shown to the user, in everyday Indonesian. */
export const fail = (reply: FastifyReply, status: number, code: string, message: string) =>
  reply.status(status).send({ error: { code, message } });
