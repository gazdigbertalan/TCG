import { config } from 'dotenv';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import { createDb } from './client.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const { db, pool } = createDb();
await migrate(db, { migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)) });
await pool.end();
console.log('migrations applied');
