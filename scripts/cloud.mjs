// Cloud start (Railway): run the database migrations, then the API and the worker side by side in one service.
// If either stops, the whole service stops so the host restarts it.
import { spawn, spawnSync } from 'node:child_process';

const run = (args) => spawn('pnpm', args, { stdio: 'inherit', env: process.env });

const migrate = spawnSync('pnpm', ['db:migrate'], { stdio: 'inherit', env: process.env });
if (migrate.status !== 0) process.exit(migrate.status ?? 1);

// the host tells the API which port to listen on
process.env.API_PORT = process.env.PORT ?? process.env.API_PORT ?? '4000';
const children = [run(['--filter', '@tcg/api', 'start']), run(['--filter', '@tcg/worker', 'start'])];
for (const c of children) {
  c.on('exit', (code) => {
    for (const o of children) if (o !== c) o.kill('SIGTERM');
    process.exit(code ?? 1);
  });
}
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => children.forEach((c) => c.kill(sig)));
