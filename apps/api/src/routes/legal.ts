import type { FastifyInstance } from 'fastify';
import { LEGAL, type LegalLang } from '../legal/content.js';

const page = (lang: LegalLang, kind: 'privacy' | 'terms') => {
  const doc = LEGAL[kind][lang];
  const other: LegalLang = lang === 'hu' ? 'en' : 'hu';
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${doc.title}</title>
<style>body{font:16px/1.55 system-ui,sans-serif;max-width:760px;margin:0 auto;padding:24px;color:#1c1c1e}
h1{font-size:26px}h2{font-size:19px;margin-top:28px}table{border-collapse:collapse;width:100%;font-size:14px}
td,th{border:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}a{color:#0a58ca}nav{font-size:14px}
@media(prefers-color-scheme:dark){body{background:#111;color:#eee}td,th{border-color:#444}a{color:#7ab4ff}}</style></head>
<body><nav><a href="/${kind}?lang=${other}">${other === 'en' ? 'English' : 'Magyar'}</a> ·
<a href="/${kind === 'privacy' ? 'terms' : 'privacy'}?lang=${lang}">${kind === 'privacy' ? (lang === 'hu' ? 'Felhasználási feltételek' : 'Terms of use') : (lang === 'hu' ? 'Adatvédelmi tájékoztató' : 'Privacy notice')}</a></nav>
<h1>${doc.title}</h1>${doc.html}</body></html>`;
};

/** Public privacy notice and terms (linked from the app, the store listing and the sign-in screen). */
export async function legalRoutes(app: FastifyInstance) {
  for (const kind of ['privacy', 'terms'] as const) {
    app.get<{ Querystring: { lang?: string } }>(`/${kind}`, async (req, reply) => {
      const lang: LegalLang = req.query.lang === 'hu' ? 'hu' : req.query.lang === 'en' ? 'en'
        : String(req.headers['accept-language'] ?? '').toLowerCase().startsWith('hu') ? 'hu' : 'en';
      return reply.header('content-type', 'text/html; charset=utf-8').send(page(lang, kind));
    });
  }
}
