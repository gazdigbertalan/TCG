import { appUser, sql, type Db } from '@tcg/db';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createLocalJWKSet, createRemoteJWKSet, importSPKI, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface AuthUser {
  id: string;
  authSubject: string;
  email: string | null;
  plan: 'free' | 'pro' | 'dealer';
  displayCurrency: string;
  country: string;
  locale: string;
}

declare module 'fastify' {
  interface FastifyRequest { user?: AuthUser }
}

export interface AuthConfig {
  /** Clerk Frontend API origin, e.g. https://direct-troll-7617.clerk.accounts.dev (token issuer) */
  issuer: string | null;
  /** Key source for verifying session tokens */
  key: JWTVerifyGetKey | CryptoKey | Uint8Array | null;
  /** Without Clerk config (local dev only): every request acts as one fixed dev user */
  devUser: boolean;
}

/** "pk_test_<base64(frontend-api-host$)>" → "https://<frontend-api-host>" */
export function issuerFromPublishableKey(pk: string): string | null {
  const m = pk.match(/^pk_(test|live)_(.+)$/);
  if (!m) return null;
  const host = Buffer.from(m[2]!, 'base64').toString('utf8').replace(/\$$/, '');
  return /^[a-z0-9.-]+$/i.test(host) ? `https://${host}` : null;
}

/**
 * Clerk session tokens are RS256 JWTs. With CLERK_JWT_KEY (the PEM "JWKS public key" from the dashboard)
 * verification needs no network; otherwise the public keys are fetched (and cached) from the issuer's JWKS.
 */
export async function authConfigFromEnv(env: NodeJS.ProcessEnv = process.env): Promise<AuthConfig> {
  const issuer = env.CLERK_PUBLISHABLE_KEY ? issuerFromPublishableKey(env.CLERK_PUBLISHABLE_KEY) : null;
  if (!issuer) {
    return { issuer: null, key: null, devUser: env.NODE_ENV !== 'production' };
  }
  const key = env.CLERK_JWT_KEY
    ? await importSPKI(env.CLERK_JWT_KEY.replace(/\\n/g, '\n'), 'RS256')
    : createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  return { issuer, key, devUser: false };
}

export const testAuthConfig = (issuer: string, jwks: Parameters<typeof createLocalJWKSet>[0]): AuthConfig =>
  ({ issuer, key: createLocalJWKSet(jwks), devUser: false });

/** Find or create our own user row for a Clerk user id. */
async function upsertUser(db: Db, subject: string, email: string | null): Promise<AuthUser> {
  const [row] = await db.insert(appUser).values({ authSubject: subject, email })
    .onConflictDoUpdate({
      target: appUser.authSubject,
      set: { email: sql`coalesce(excluded.email, ${appUser.email})`, updatedAt: sql`case when ${appUser.email} is distinct from excluded.email then now() else ${appUser.updatedAt} end` },
    })
    .returning();
  return {
    id: row!.id, authSubject: row!.authSubject, email: row!.email, plan: row!.plan,
    displayCurrency: row!.displayCurrency.trim(), country: row!.country.trim(), locale: row!.locale,
  };
}

/** preHandler: 401 unless the request carries a valid Clerk session token. Sets req.user. */
export function requireUser(db: Db, cfg: AuthConfig) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (cfg.devUser) {
      req.user = await upsertUser(db, 'dev-user', 'dev@localhost');
      return;
    }
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token || !cfg.issuer || !cfg.key) return reply.status(401).send({ error: 'unauthenticated' });
    try {
      const { payload } = await jwtVerify(token, cfg.key as JWTVerifyGetKey, {
        issuer: cfg.issuer,
        algorithms: ['RS256'],
        clockTolerance: 5,
      });
      if (!payload.sub) throw new Error('no subject');
      const email = typeof payload.email === 'string' && payload.email.includes('@') ? payload.email : null;
      req.user = await upsertUser(db, payload.sub, email);
    } catch (err) {
      req.log.info({ err: String(err) }, 'auth: token rejected');
      return reply.status(401).send({ error: 'unauthenticated' });
    }
  };
}
