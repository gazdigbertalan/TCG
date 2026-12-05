/**
 * Change a user's plan until payments exist, e.g. to try premium hot-deal alerts:
 *   pnpm user:plan you@example.com pro
 *   pnpm user:plan --list
 */
import { createDb, sql } from '@tcg/db';
import { env } from '../env.js';

const [arg, plan] = process.argv.slice(2);
const { db, pool } = createDb(env.databaseUrl);
try {
  if (!arg || arg === '--list') {
    const r = await db.execute<{ email: string | null; plan: string; created_at: string }>(sql`select email, plan, created_at from app_user order by created_at`);
    for (const u of r.rows) console.log(`${u.plan.padEnd(7)} ${u.email ?? '(no email)'}`);
    if (!arg) console.log('\nusage: pnpm user:plan <email> <free|pro|dealer>');
  } else {
    if (!['free', 'pro', 'dealer'].includes(plan ?? '')) throw new Error('plan must be free, pro or dealer');
    const r = await db.execute(sql`update app_user set plan = ${plan}, updated_at = now() where lower(email) = lower(${arg})`);
    console.log(r.rowCount ? `${arg} → ${plan}` : `no user with email ${arg} (sign in to the app once first)`);
  }
} finally {
  await pool.end();
}
