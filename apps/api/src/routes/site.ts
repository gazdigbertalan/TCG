import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';

/**
 * The public landing page (holohunter.eu points at this server too), in Hungarian or English, with the beta
 * sign-up form (posts to /v1/waitlist) and links to the privacy notice and terms.
 */
type Lang = 'hu' | 'en';
const CONTACT = 'info@holohunter.eu';

const T = {
  hu: {
    title: 'Holo Hunter – Pokémon-gyűjtemény és árfigyelő európai gyűjtőknek, Cardmarket-árakkal',
    desc: 'Pokémon-kártyák felismerése egy fotóval, Cardmarket-árak euróban, gyűjtemény és árfigyelés európai gyűjtőknek, 23 nyelven.',
    badge: 'Európai gyűjtőknek · Android · zárt béta hamarosan',
    h1: 'A Pokémon-gyűjteményed, európai árakon.',
    lead: 'Fotózz le egy lapot vagy egy teljes mappaoldalt: a Holo Hunter felismeri a kártyáidat, és a Cardmarket napi árain, euróban mutatja meg, mennyit érnek. Nem amerikai árakon, dollárban: azon a piacon, ahol Európában vesznek és eladnak.',
    cta: 'Jelentkezem a bétára',
    email: 'e-mail-címed',
    sending: 'Küldés…',
    ok: 'Köszönjük! Írunk, amikor indul a béta.',
    err: 'Valami hiba történt. Próbáld újra.',
    featTitle: 'Mit tud?',
    feats: [
      ['Szkennelés egy fotóval', 'Fotózd le a lapot, vagy válassz képet a galériából. A felismerő a lap képét és a rajta lévő nevet, sorszámot is figyelembe veszi.'],
      ['Egész mappaoldal egyszerre', 'Egy 9 vagy 16 zsebes oldal minden lapját külön felismeri. Ahol bizonytalan, három tippet ad, te választasz.'],
      ['Cardmarket-árak, lapra pontosan', 'Az árak naponta, közvetlenül a Cardmarkettől jönnek, euróban. Az azonos nevű változatokat (sima, full art, újrakiadás) külön kezeljük, hogy ne egy másik lap árát lásd.'],
      ['Árfigyelés', 'Állíts be célárat egy lapra, és az app szól, ha az eBay-en olcsóbban felbukkan, a szállítással együtt számolva.'],
      ['A te nyelveden', '23 európai nyelven, magyarul is. A pénznemet te választod, az árat a napi árfolyamon számoljuk át.'],
    ],
    stepsTitle: 'Hogyan működik?',
    steps: ['Fotózd le a lapot vagy a mappaoldalt, jó fénynél, felülről.', 'Nézd át a találatokat: ahol kell, koppints a helyesre.', 'Egy gombbal a gyűjteményedbe kerülnek, az árukkal együtt.'],
    betaTitle: 'Legyél bétatesztelő',
    betaText: 'A zárt béta a Google Playen indul. Add meg az e-mail-címed, és elküldjük a meghívót. Androidos telefon kell hozzá.',
    privacy: 'Adatvédelmi tájékoztató', terms: 'Felhasználási feltételek', contact: 'Kapcsolat',
    disclaimer: 'Az árak harmadik féltől származó adatokon alapuló becslések (Cardmarket árlista, eBay-ajánlatok), nem befektetési tanácsok. A Holo Hunter független, nem áll kapcsolatban a Nintendóval, a The Pokémon Companyvel, az eBay-jel vagy a Cardmarkettel.',
    other: 'English',
  },
  en: {
    title: 'Holo Hunter – Pokémon collection and price tracker for European collectors, with Cardmarket prices',
    desc: 'Recognise Pokémon cards with one photo, see Cardmarket prices in euro, keep your collection and price alerts. Made for European collectors, in 23 languages.',
    badge: 'For European collectors · Android · closed beta soon',
    h1: 'Your Pokémon collection, at European prices.',
    lead: 'Snap one card or a whole binder page: Holo Hunter recognises your cards and shows what they are worth at Cardmarket’s daily prices, in euro. Not US prices in dollars: the market where Europe actually buys and sells.',
    cta: 'Join the beta',
    email: 'your e-mail',
    sending: 'Sending…',
    ok: "Thanks! We'll write when the beta opens.",
    err: 'Something went wrong. Please try again.',
    featTitle: 'What it does',
    feats: [
      ['Scan with one photo', 'Take a photo of the card or pick one from your gallery. Recognition uses the artwork as well as the name and number printed on it.'],
      ['A whole binder page at once', 'Every card on a 9 or 16 pocket page is recognised on its own. Where it is unsure, it offers three guesses and you pick.'],
      ['Cardmarket prices, card by card', 'Prices come straight from Cardmarket every day, in euro. Printings with the same name (regular, full art, reprint) are kept apart, so you never see another card’s price.'],
      ['Price alerts', 'Set a target price for a card and the app tells you when it turns up cheaper on eBay, shipping included.'],
      ['In your language', '23 European languages. Pick your currency; prices are converted at the day’s rate.'],
    ],
    stepsTitle: 'How it works',
    steps: ['Photograph the card or the binder page, in good light, from straight above.', 'Check the matches and tap the right card where needed.', 'Add them to your collection with one tap, prices included.'],
    betaTitle: 'Become a beta tester',
    betaText: "The closed beta starts on Google Play. Leave your e-mail and we'll send you an invitation. You need an Android phone.",
    privacy: 'Privacy notice', terms: 'Terms of use', contact: 'Contact',
    disclaimer: 'Prices are estimates based on third-party data (Cardmarket price guide, eBay listings), not financial advice. Holo Hunter is independent and not affiliated with Nintendo, The Pokémon Company, eBay or Cardmarket.',
    other: 'Magyar',
  },
} as const;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function landingPage(lang: Lang): string {
  const t = T[lang];
  const other: Lang = lang === 'hu' ? 'en' : 'hu';
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t.title)}</title><meta name="description" content="${esc(t.desc)}">
<meta property="og:title" content="Holo Hunter"><meta property="og:description" content="${esc(t.desc)}">
<meta property="og:image" content="/icon.png"><link rel="icon" href="/favicon.png">
<style>
:root{--bg:#0E1215;--card:#171C21;--line:#262D35;--text:#EEF1F3;--muted:#9AA4AB;--brass:#F0B04F;--ink:#1A1408}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:17px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--brass)}main{max-width:1040px;margin:0 auto;padding:0 16px 56px}
nav{display:flex;justify-content:space-between;align-items:center;padding:18px 0;gap:12px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:20px;color:var(--text);text-decoration:none}
.brand img{width:36px;height:36px;border-radius:9px}
.hero{display:grid;grid-template-columns:1.25fr .75fr;gap:40px;align-items:center;padding:48px 0 56px}
.badge{display:inline-block;font-size:13px;font-weight:700;color:var(--brass);border:1px solid var(--brass);border-radius:999px;padding:3px 12px;margin-bottom:18px}
h1{font-size:clamp(32px,5.6vw,52px);line-height:1.08;letter-spacing:-.02em;margin:0 0 16px}
.lead{color:var(--muted);font-size:19px;margin:0 0 26px;max-width:600px}
.art{display:flex;justify-content:center}.art img{width:min(260px,70vw);border-radius:56px;box-shadow:0 24px 80px rgba(240,176,79,.18)}
form{display:flex;gap:10px;flex-wrap:wrap;max-width:560px}
input{flex:1 1 240px;min-width:0;height:52px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--text);padding:0 16px;font-size:16px}
button{height:52px;border:0;border-radius:12px;padding:0 22px;font-weight:800;font-size:16px;background:var(--brass);color:var(--ink);cursor:pointer}
button:disabled{opacity:.6}.msg{min-height:24px;margin:10px 0 0;font-size:15px}.ok{color:#5BD08A}.err{color:#FF7A6B}
h2{font-size:28px;margin:0 0 18px;letter-spacing:-.01em}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin-bottom:56px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px}
.card h3{margin:0 0 6px;font-size:18px}.card p{margin:0;color:var(--muted);font-size:16px}
ol{counter-reset:s;list-style:none;padding:0;margin:0 0 56px;display:grid;gap:12px}
ol li{counter-increment:s;display:flex;gap:14px;align-items:flex-start;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px}
ol li::before{content:counter(s);flex:0 0 30px;height:30px;border-radius:50%;background:var(--brass);color:var(--ink);font-weight:800;display:grid;place-items:center}
.beta{background:linear-gradient(135deg,#1C232A,#141A1F);border:1px solid var(--line);border-radius:20px;padding:28px;margin-bottom:56px}
.beta p{color:var(--muted);margin:0 0 18px}
footer{border-top:1px solid var(--line);padding-top:20px;color:var(--muted);font-size:14px}
footer .links{display:flex;flex-wrap:wrap;gap:8px 18px;margin-bottom:12px}
@media(max-width:760px){.hero{grid-template-columns:1fr;padding:24px 0 40px;gap:28px}.art{order:-1}.art img{width:140px;border-radius:32px}}
</style></head><body><main>
<nav><a class="brand" href="/?lang=${lang}"><img src="/icon.png" alt="">Holo Hunter</a><a href="/?lang=${other}">${t.other}</a></nav>
<section class="hero"><div>
<span class="badge">${esc(t.badge)}</span><h1>${esc(t.h1)}</h1><p class="lead">${esc(t.lead)}</p>
${form('top', t)}
</div><div class="art"><img src="/icon.png" alt="Holo Hunter"></div></section>
<h2>${esc(t.featTitle)}</h2>
<div class="grid">${t.feats.map(([h, p]) => `<div class="card"><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div>
<h2>${esc(t.stepsTitle)}</h2>
<ol>${t.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
<section class="beta" id="beta"><h2>${esc(t.betaTitle)}</h2><p>${esc(t.betaText)}</p>${form('bottom', t)}</section>
<footer><div class="links"><a href="/privacy?lang=${lang}">${esc(t.privacy)}</a><a href="/terms?lang=${lang}">${esc(t.terms)}</a><a href="/delete-account?lang=${lang}">${lang === 'hu' ? 'Fiók törlése' : 'Delete account'}</a>
<span>${esc(t.contact)}: <a href="mailto:${CONTACT}">${CONTACT}</a></span></div>${esc(t.disclaimer)}</footer>
</main><script>
document.querySelectorAll('form').forEach(function(f){f.addEventListener('submit',function(e){e.preventDefault();
var b=f.querySelector('button'),m=f.nextElementSibling;b.disabled=true;b.textContent=${JSON.stringify(t.sending)};
var ref=new URLSearchParams(location.search).get('ref')||'landing';
fetch('/v1/waitlist',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:f.email.value,source:ref})})
.then(function(r){if(!r.ok)throw 0;m.className='msg ok';m.textContent=${JSON.stringify(t.ok)};f.reset();})
.catch(function(){m.className='msg err';m.textContent=${JSON.stringify(t.err)};})
.finally(function(){b.disabled=false;b.textContent=${JSON.stringify(t.cta)};});});});
</script></body></html>`;
}

function form(id: string, t: (typeof T)[Lang]): string {
  return `<form id="f-${id}"><input type="email" name="email" required autocomplete="email" placeholder="${esc(t.email)}" aria-label="${esc(t.email)}">`
    + `<button type="submit">${esc(t.cta)}</button></form><p class="msg" role="status"></p>`;
}

const DELETE = {
  hu: {
    title: 'Fiók törlése – Holo Hunter',
    h1: 'A Holo Hunter-fiók és az adatok törlése',
    body: `<p>A fiókodat és minden hozzá tartozó adatot (e-mail-cím, beállítások, gyűjtemény, figyelőlista, célárak,
riasztások, push-azonosító, hibabejelentések) bármikor törölheted.</p>
<h2>Az appban</h2><ol><li>Nyisd meg a Holo Hunter appot, és jelentkezz be.</li><li>Menj a <b>Profil</b> fülre.</li>
<li>Koppints a <b>Fiók törlése</b> gombra, és erősítsd meg.</li></ol>
<p>A törlés azonnali és végleges.</p>
<h2>Ha már nincs meg az app</h2><p>Írj a <a href="mailto:${CONTACT}?subject=Fi%C3%B3k%20t%C3%B6rl%C3%A9se">${CONTACT}</a> címre arról az
e-mail-címről, amellyel regisztráltál, „Fiók törlése” tárggyal. 30 napon belül töröljük a fiókot és minden adatát,
és visszaigazoljuk.</p>
<h2>Mi marad meg?</h2><p>Semmi, ami hozzád köthető. A szerver technikai naplói (IP-cím, időpont) néhány hét után
maguktól törlődnek.</p>`,
    back: 'Vissza a főoldalra', privacy: 'Adatvédelmi tájékoztató', other: 'English',
  },
  en: {
    title: 'Delete account – Holo Hunter',
    h1: 'Deleting your Holo Hunter account and data',
    body: `<p>You can delete your account and all its data (e-mail address, settings, collection, watchlist, target
prices, alerts, push token, match reports) at any time.</p>
<h2>In the app</h2><ol><li>Open the Holo Hunter app and sign in.</li><li>Go to the <b>Profile</b> tab.</li>
<li>Tap <b>Delete account</b> and confirm.</li></ol>
<p>Deletion is immediate and permanent.</p>
<h2>If you no longer have the app</h2><p>Write to <a href="mailto:${CONTACT}?subject=Delete%20account">${CONTACT}</a> from the
e-mail address you signed up with, with the subject “Delete account”. We delete the account and all its data within
30 days and confirm it.</p>
<h2>What is kept?</h2><p>Nothing linked to you. The server's technical logs (IP address, time) expire on their own after
a few weeks.</p>`,
    back: 'Back to the home page', privacy: 'Privacy notice', other: 'Magyar',
  },
} as const;

export function deletePage(lang: Lang): string {
  const d = DELETE[lang];
  const other: Lang = lang === 'hu' ? 'en' : 'hu';
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${d.title}</title><link rel="icon" href="/favicon.png"><style>body{font:16px/1.6 system-ui,sans-serif;max-width:720px;margin:0 auto;padding:24px 16px;
background:#0E1215;color:#EEF1F3}a{color:#F0B04F}h1{font-size:28px;line-height:1.2}h2{font-size:19px;margin-top:28px}nav{display:flex;gap:16px;font-size:14px}</style></head>
<body><nav><a href="/?lang=${lang}">${d.back}</a><a href="/privacy?lang=${lang}">${d.privacy}</a><a href="/delete-account?lang=${other}">${d.other}</a></nav>
<h1>${d.h1}</h1>${d.body}</body></html>`;
}

const asset = (name: string) => readFileSync(new URL(`../../assets/${name}`, import.meta.url));

export async function siteRoutes(app: FastifyInstance) {
  const icon = asset('icon-256.png'), favicon = asset('favicon-64.png');
  app.get<{ Querystring: { lang?: string } }>('/', async (req, reply) => {
    const lang: Lang = req.query.lang === 'hu' ? 'hu' : req.query.lang === 'en' ? 'en'
      : String(req.headers['accept-language'] ?? '').toLowerCase().startsWith('hu') ? 'hu' : 'en';
    return reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'public, max-age=300').send(landingPage(lang));
  });
  app.get<{ Querystring: { lang?: string } }>('/delete-account', async (req, reply) => {
    const lang: Lang = req.query.lang === 'hu' ? 'hu' : req.query.lang === 'en' ? 'en'
      : String(req.headers['accept-language'] ?? '').toLowerCase().startsWith('hu') ? 'hu' : 'en';
    return reply.header('content-type', 'text/html; charset=utf-8').send(deletePage(lang));
  });
  app.get('/icon.png', async (_req, reply) => reply.header('content-type', 'image/png').header('cache-control', 'public, max-age=86400').send(icon));
  app.get('/favicon.png', async (_req, reply) => reply.header('content-type', 'image/png').header('cache-control', 'public, max-age=86400').send(favicon));
}
