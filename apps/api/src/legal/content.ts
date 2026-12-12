/**
 * Privacy notice and terms of use, served at /privacy and /terms (?lang=en). Kept here so the app, the store
 * listing and Clerk can link one public URL. Update EFFECTIVE when the text changes.
 */
export const EFFECTIVE = '2026-12-12';
/** the app's public name: one place to change it */
export const APP_NAME = 'Holo Hunter';
const CONTROLLER = 'Gazdig Bertalan';
const CONTACT = 'info@holohunter.eu';

export type LegalLang = 'hu' | 'en';
export interface LegalDoc { title: string; html: string }

const privacyHu = `
<p>Hatályos: ${EFFECTIVE}</p>
<h2>1. Ki kezeli az adataidat?</h2>
<p>A ${APP_NAME} alkalmazást (a továbbiakban: „App”) magánszemélyként üzemelteti: <b>${CONTROLLER}</b>, Magyarország
(a továbbiakban: „mi”). Kapcsolat adatvédelmi ügyekben: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>

<h2>2. Milyen adatokat kezelünk és miért?</h2>
<table>
<tr><th>Adat</th><th>Cél</th><th>Jogalap</th><th>Meddig</th></tr>
<tr><td>E-mail-cím, név és profilkép (a Google- vagy Apple-fiókodból, a bejelentkezés-szolgáltatónál tárolva), bejelentkezési azonosító</td><td>Fiók létrehozása, bejelentkezés</td><td>Szerződés teljesítése (GDPR 6. cikk (1) b))</td><td>A fiók törléséig</td></tr>
<tr><td>Beállítások (pénznem, ország, nyelv)</td><td>Árak és szállítási költség megjelenítése</td><td>Szerződés teljesítése</td><td>A fiók törléséig</td></tr>
<tr><td>Figyelőlista, célárak, gyűjtemény</td><td>A funkciók működése</td><td>Szerződés teljesítése</td><td>A fiók törléséig, vagy amíg törlöd</td></tr>
<tr><td>Értesítések (riasztások)</td><td>Értesítés a feltételeidnek megfelelő hirdetésekről</td><td>Szerződés teljesítése</td><td>Amíg a hirdetés elérhető, legfeljebb a fiók törléséig</td></tr>
<tr><td>Push-értesítési azonosító (eszköztoken)</td><td>Értesítések kézbesítése a telefonodra</td><td>Szerződés teljesítése</td><td>Amíg az értesítések be vannak kapcsolva, legfeljebb a fiók törléséig</td></tr>
<tr><td>Hibabejelentések („nem ez a kártya”)</td><td>A felismerés javítása</td><td>Jogos érdek (GDPR 6. cikk (1) f))</td><td>A fiók törléséig</td></tr>
<tr><td>Szerver-naplók (IP-cím, időpont, kérés)</td><td>Biztonság, hibakeresés</td><td>Jogos érdek</td><td>A tárhelyszolgáltató naplómegőrzési ideje szerint, néhány hét</td></tr>
</table>
<p><b>Kártyafelismerés:</b> a kamerával vagy képernyőképből kiolvasott szöveget, illetve a beírt szöveget csak a kártya
azonosításához küldjük el a szerverünkre, és <b>nem tároljuk</b>. A kamerás felismeréskor a lapról készült, kivágott és
lekicsinyített fotót is elküldjük a szerverünkre: csak a lap képi összehasonlítására használjuk, és <b>nem tároljuk</b>. Kivétel: ha a bétateszt rejtett tesztmódját bekapcsolod, a több lapot tartalmazó képet hibakeresés céljából 7 napig megőrizzük, utána automatikusan töröljük.</p>
<p>Nem használunk hirdetési vagy követő sütiket, nem adjuk el és nem adjuk tovább hirdetési célra az adataidat,
és nem végzünk automatizált döntéshozatalt vagy profilalkotást.</p>

<h2>3. eBay-adatok</h2>
<p>Az App az eBay nyilvános hirdetéseit jeleníti meg az eBay hivatalos API-ján keresztül. Az eladók felhasználónevét
nem tároljuk. A hirdetéseket csak ideiglenesen tároljuk, és amint már nem érhetők el az eBayen, töröljük őket.
A vásárlás az eBayen történik, arra az eBay feltételei és
<a href="https://www.ebay.com/help/policies/member-behaviour-policies/user-privacy-notice-privacy-policy?id=4260">adatvédelmi
tájékoztatója</a> vonatkoznak. Adatkezelésünk összhangban van az eBay adatvédelmi tájékoztatójával: személyes adatot
nem kezelünk olyan módon, ahogy az eBay sem tehetné.</p>

<h2>4. Kik férnek hozzá (adatfeldolgozók)?</h2>
<ul>
<li><b>Clerk, Inc.</b> (USA): bejelentkezés és fiókkezelés.</li>
<li><b>Railway Corp.</b> (USA, szerverek az EU-ban): a szerver üzemeltetése.</li>
<li><b>Neon, Inc.</b> (USA): adatbázis.</li>
<li><b>Expo (650 Industries, Inc.)</b> és <b>Google Firebase Cloud Messaging</b> (USA): push-értesítések kézbesítése.</li>
</ul>
<p>Az Európai Gazdasági Térségen kívüli adattovábbítás az Európai Bizottság általános szerződési feltételei
(SCC) vagy az EU–USA adatvédelmi keretrendszer alapján történik.</p>

<h2>5. A jogaid</h2>
<p>Kérheted az adataidhoz való hozzáférést, azok helyesbítését, törlését, a kezelés korlátozását, az adathordozhatóságot,
és tiltakozhatsz a jogos érdeken alapuló adatkezelés ellen. A fiókodat és minden hozzá tartozó adatot bármikor
törölheted az Appban: <b>Profil → Fiók törlése</b>. Egyéb kérést a fenti e-mail-címre küldj; 30 napon belül válaszolunk.</p>
<p>Panaszt tehetsz a Nemzeti Adatvédelmi és Információszabadság Hatóságnál (NAIH, 1055 Budapest, Falk Miksa utca 9–11.,
<a href="https://naih.hu">naih.hu</a>) vagy a lakóhelyed szerinti adatvédelmi hatóságnál.</p>

<h2>6. Életkor</h2>
<p>Az App 16 éven felülieknek szól. 16 év alatt csak szülői vagy gondviselői hozzájárulással használható.</p>

<h2>7. Biztonság</h2>
<p>Az adatokat titkosított kapcsolaton (HTTPS) továbbítjuk, az adatbázishoz csak titkosítva és hitelesítve lehet
hozzáférni, és csak az üzemeltető fér hozzá.</p>

<h2>8. Változások</h2>
<p>Ha a tájékoztató lényegesen változik, az Appban jelezzük. Az aktuális változat mindig ezen az oldalon olvasható.</p>
`;

const privacyEn = `
<p>Effective: ${EFFECTIVE}</p>
<h2>1. Who is responsible for your data?</h2>
<p>The ${APP_NAME} app (the “App”) is run by a private individual: <b>${CONTROLLER}</b>, Hungary (“we”).
Privacy contact: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>

<h2>2. What we process and why</h2>
<table>
<tr><th>Data</th><th>Purpose</th><th>Legal basis</th><th>Kept</th></tr>
<tr><td>Email address, name and profile picture (from your Google or Apple account, kept by the sign-in provider), sign-in ID</td><td>Creating your account, signing in</td><td>Contract (GDPR Art. 6(1)(b))</td><td>Until the account is deleted</td></tr>
<tr><td>Settings (currency, country, language)</td><td>Showing prices and delivery costs</td><td>Contract</td><td>Until the account is deleted</td></tr>
<tr><td>Watchlist, target prices, collection</td><td>Running these features</td><td>Contract</td><td>Until you delete them or the account</td></tr>
<tr><td>Notifications (alerts)</td><td>Telling you about listings that match your conditions</td><td>Contract</td><td>While the listing is available, at most until the account is deleted</td></tr>
<tr><td>Push notification token</td><td>Delivering notifications to your phone</td><td>Contract</td><td>While notifications are on, at most until the account is deleted</td></tr>
<tr><td>Match reports (“not this card”)</td><td>Improving card recognition</td><td>Legitimate interest (GDPR Art. 6(1)(f))</td><td>Until the account is deleted</td></tr>
<tr><td>Server logs (IP address, time, request)</td><td>Security, debugging</td><td>Legitimate interest</td><td>As kept by the hosting provider, a few weeks</td></tr>
</table>
<p><b>Card recognition:</b> text read by the camera or from a screenshot, and text you type, is sent to our server
only to identify the card and is <b>not stored</b>. For camera recognition the photo of the card, cropped and scaled down,
is also sent to our server: it is used only to compare the card's picture and is <b>not stored</b>. The one exception: if you turn on the beta's hidden test mode, a picture of several cards is kept for 7 days to look into recognition errors, then deleted automatically.</p>
<p>We use no advertising or tracking cookies, do not sell your data or share it for advertising, and do no automated
decision-making or profiling.</p>

<h2>3. eBay data</h2>
<p>The App shows public eBay listings through eBay’s official API. We do not store seller user names. Listings are
kept only temporarily and are deleted once they are no longer available on eBay. Purchases happen on eBay, under
eBay’s terms and <a href="https://www.ebay.com/help/policies/member-behaviour-policies/user-privacy-notice-privacy-policy?id=4260">privacy
notice</a>. Our processing is consistent with eBay’s privacy notice: we do not process personal information in any
way eBay could not.</p>

<h2>4. Who processes data for us</h2>
<ul>
<li><b>Clerk, Inc.</b> (USA): sign-in and accounts.</li>
<li><b>Railway Corp.</b> (USA, servers in the EU): server hosting.</li>
<li><b>Neon, Inc.</b> (USA): database.</li>
<li><b>Expo (650 Industries, Inc.)</b> and <b>Google Firebase Cloud Messaging</b> (USA): push notification delivery.</li>
</ul>
<p>Transfers outside the European Economic Area rely on the European Commission’s Standard Contractual Clauses or
the EU–US Data Privacy Framework.</p>

<h2>5. Your rights</h2>
<p>You may ask for access to, correction or deletion of your data, restriction of processing and data portability,
and you may object to processing based on legitimate interest. You can delete your account and all its data at any
time in the App: <b>Profile → Delete account</b>. Send other requests to the address above; we answer within 30 days.</p>
<p>You may complain to the Hungarian supervisory authority (NAIH, Falk Miksa utca 9–11, 1055 Budapest,
<a href="https://naih.hu">naih.hu</a>) or to the authority where you live.</p>

<h2>6. Age</h2>
<p>The App is meant for people aged 16 and over. Under 16, it may be used only with a parent’s or guardian’s consent.</p>

<h2>7. Security</h2>
<p>Data travels over encrypted connections (HTTPS); the database is reachable only encrypted and authenticated, and
only by the operator.</p>

<h2>8. Changes</h2>
<p>If this notice changes materially, the App will say so. The current version is always on this page.</p>
`;

const termsHu = `
<p>Hatályos: ${EFFECTIVE}</p>
<h2>1. A szolgáltatás</h2>
<p>A ${APP_NAME} („App”) gyűjthető kártyák kereséséhez, figyeléséhez és nyilvántartásához nyújt segítséget, és
megjeleníti az eBay nyilvános hirdetéseit. Üzemeltető: ${CONTROLLER}, Magyarország, <a href="mailto:${CONTACT}">${CONTACT}</a>.
Az App használatával, illetve a regisztrációval elfogadod ezeket a feltételeket.</p>

<h2>2. Nem vagyunk az eBay, sem a kártyák kiadója</h2>
<p>Az App független szolgáltatás. Nem áll kapcsolatban az eBay Inc.-vel, a The Pokémon Company-val, a Nintendóval,
a Creatures Inc.-vel vagy a GAME FREAK Inc.-vel, és ezek nem támogatják. A nevek és képek a jogtulajdonosaik
tulajdonát képezik, és csak a kártyák azonosítására szolgálnak.</p>

<h2>3. eBay-tartalom</h2>
<p>Az App az eBay-tartalmat az <a href="https://developer.ebay.com/join/api-license-agreement">eBay API licencszerződés</a>
alapján jeleníti meg. Az eBay-tartalmat csak arra kapod meg, hogy az App képernyőjén megjelenítsd. Ezzel kapcsolatban:</p>
<ul>
<li>az eBay-tartalom megjelenítésére vonatkozó jogod az eBay API licencszerződés rád vonatkozó feltételeinek hatálya
alá tartozik, és ezeket be kell tartanod;</li>
<li>az eBay Inc. e feltételek harmadik fél kedvezményezettje, és közvetlenül érvényesítheti őket veled szemben;</li>
<li>ez a jog bármikor visszavonható.</li>
</ul>
<p>Az eBay-tartalmat nem gyűjtheted ki tömegesen, nem árusíthatod, és az App megkerülésével nem érheted el.
A vásárlás az eBayen történik, az eBay felhasználási feltételei szerint. A hirdetések adatai (ár, szállítás,
elérhetőség) eltérhetnek az eBayen láthatótól; mindig az eBayen látható adat az irányadó.</p>

<h2>4. Árak és tájékoztatás</h2>
<p>Az Appban látható árak, árfolyamok, szállítási, vám- és áfabecslések tájékoztató jellegűek, és nem minősülnek
befektetési vagy pénzügyi tanácsnak. A vásárlási döntésért és a hirdetések ellenőrzéséért te felelsz.</p>

<h2>5. Fiók</h2>
<p>A fiókodért és a bejelentkezési adataid biztonságáért te felelsz. A fiókodat bármikor törölheted az Appban
(Profil → Fiók törlése). Visszaélés vagy e feltételek megsértése esetén a fiókot felfüggeszthetjük vagy törölhetjük.</p>

<h2>6. Tiltott használat</h2>
<p>Tilos az Appot automatizáltan használni, a szervert túlterhelni, a biztonsági intézkedéseket megkerülni, vagy az
Appot jogszabályba, illetve az eBay szabályaiba ütköző célra használni.</p>

<h2>7. Felelősség</h2>
<p>Az Appot „ahogy van” alapon nyújtjuk, folyamatos elérhetőségét nem garantáljuk. A jogszabályok által megengedett
legnagyobb mértékben nem felelünk az App használatából, a megjelenített adatok pontatlanságából vagy harmadik felek
(például eladók) magatartásából eredő károkért. Ez nem korlátozza a fogyasztóként téged megillető, kötelező jogokat.</p>

<h2>8. Változások, irányadó jog</h2>
<p>A feltételeket módosíthatjuk; a lényeges változásokat az Appban jelezzük. A feltételekre a magyar jog az irányadó,
a fogyasztókat lakóhelyük szerint megillető kötelező szabályok sérelme nélkül.</p>
`;

const termsEn = `
<p>Effective: ${EFFECTIVE}</p>
<h2>1. The service</h2>
<p>${APP_NAME} (the “App”) helps you find, watch and catalogue collectible cards, and shows public eBay listings.
Operator: ${CONTROLLER}, Hungary, <a href="mailto:${CONTACT}">${CONTACT}</a>. By using the App or creating an account
you accept these terms.</p>

<h2>2. We are not eBay or the card publishers</h2>
<p>The App is independent. It is not affiliated with or endorsed by eBay Inc., The Pokémon Company, Nintendo,
Creatures Inc. or GAME FREAK Inc. Names and images belong to their owners and are used only to identify cards.</p>

<h2>3. eBay content</h2>
<p>The App displays eBay content under the <a href="https://developer.ebay.com/join/api-license-agreement">eBay API License
Agreement</a>. You receive eBay content only to display it on your screen through the App. Accordingly:</p>
<ul>
<li>your right to display eBay content is subject to, and you must comply with, the terms of the eBay API License
Agreement as they apply to you;</li>
<li>eBay Inc. is a third-party beneficiary of these terms and may enforce them against you directly;</li>
<li>this right may be revoked at any time.</li>
</ul>
<p>You may not harvest eBay content in bulk, sell it, or access it other than through the App. Purchases happen on
eBay under eBay’s User Agreement. Listing data (price, postage, availability) may differ from eBay; what eBay shows
always prevails.</p>

<h2>4. Prices and information</h2>
<p>Prices, exchange rates and postage, customs and VAT estimates in the App are for information only and are not
investment or financial advice. You are responsible for your buying decisions and for checking listings.</p>

<h2>5. Account</h2>
<p>You are responsible for your account and the security of your sign-in. You can delete your account at any time in
the App (Profile → Delete account). We may suspend or delete accounts that are misused or break these terms.</p>

<h2>6. Prohibited use</h2>
<p>Do not use the App in an automated way, overload the server, get around security measures, or use the App for
anything unlawful or against eBay’s rules.</p>

<h2>7. Liability</h2>
<p>The App is provided “as is”, without a guarantee of availability. To the extent the law allows, we are not liable
for damage arising from using the App, from inaccurate data shown, or from the conduct of third parties such as
sellers. This does not limit your mandatory rights as a consumer.</p>

<h2>8. Changes, governing law</h2>
<p>We may change these terms and will announce material changes in the App. Hungarian law governs these terms,
without prejudice to mandatory consumer protection rules of the country where you live.</p>
`;

export const LEGAL: Record<'privacy' | 'terms', Record<LegalLang, LegalDoc>> = {
  privacy: {
    hu: { title: `Adatvédelmi tájékoztató – ${APP_NAME}`, html: privacyHu },
    en: { title: `Privacy notice – ${APP_NAME}`, html: privacyEn },
  },
  terms: {
    hu: { title: `Felhasználási feltételek – ${APP_NAME}`, html: termsHu },
    en: { title: `Terms of use – ${APP_NAME}`, html: termsEn },
  },
};
