import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';

export const DELETION_PATH = '/ebay/account-deletion';

/** The URL exactly as entered on the eBay developer portal: EBAY_DELETION_ENDPOINT, else this request's own URL. */
function endpointOf(req: FastifyRequest): string {
  const fixed = process.env.EBAY_DELETION_ENDPOINT?.trim();
  if (fixed) return fixed;
  const proto = String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0]!.trim();
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '').split(',')[0]!.trim();
  return `${proto}://${host}${DELETION_PATH}`;
}

export const challengeResponse = (code: string, token: string, endpoint: string) =>
  createHash('sha256').update(code).update(token).update(endpoint).digest('hex');

/**
 * eBay Marketplace Account Deletion notifications (required for every app that keeps eBay data).
 * GET ?challenge_code= proves we own the endpoint; POST is a user's account deletion. We store no eBay user
 * names or IDs (seller names are never kept), so there is nothing to delete: the notification is acknowledged
 * and not stored. EBAY_VERIFICATION_TOKEN is the token entered on the portal (set in Railway, never committed).
 */
export async function ebayDeletionRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { challenge_code?: string } }>(DELETION_PATH, async (req, reply) => {
    const token = process.env.EBAY_VERIFICATION_TOKEN?.trim();
    const code = req.query.challenge_code;
    if (!token) return reply.code(503).send({ error: 'not configured' });
    if (!code) return reply.code(400).send({ error: 'challenge_code required' });
    return reply.header('content-type', 'application/json').send({ challengeResponse: challengeResponse(code, token, endpointOf(req)) });
  });
  app.post(DELETION_PATH, async (req, reply) => {
    req.log.info({ topic: (req.body as { metadata?: { topic?: string } } | null)?.metadata?.topic }, 'eBay account deletion notice (nothing stored)');
    return reply.code(204).send();
  });
}
