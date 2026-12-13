# Muse-nak: Cardmarket-termékek kézi párosítása (Holo Hunter, 2026-12-13)

Másold be Muse-nak egyben, és csatold mellé a `cardmarket-parositas-lista.xlsx` fájlt.

---

## Összefoglaló: mi a probléma

A Holo Hunter a lapok Cardmarket-árát a Cardmarket nyilvános árlistájából veszi (price guide, naponta frissül). Hogy melyik laphoz melyik Cardmarket-termék (`idProduct`) tartozik, azt a TCGdex adja meg. A TCGdex azonban 696 Cardmarket-terméket több laphoz is hozzárendel. Ez 1 466 lapot érint, jellemzően egy sima lapot és a full art, alternatív vagy secret változatát.

Mit csináltunk eddig:
- A Cardmarket nyilvános terméklistájából (a terméknévben szerepelnek a lap támadásai, pl. „Flareon EX [Flash Fire | Blaze Ball]”) és a lapszám-sorrendből automatikusan szétválasztottunk 556 lapot (a szerveren 570-et).
- Ellenőrzés: a TCGdex egyedi hozzárendeléseivel 98,7–99,5%-ban egyezik.
- A szúrópróba 11 lapon (pl. Flareon EX RC28: nálunk 118,80 €, a Cardmarketen 118,28 €) azt mutatta, hogy a párosítás jó, és az eltérés csak a napi árváltozás.

**910 lapnál** nem dönthető el automatikusan, melyik termék az övé, mert a Cardmarket terméklistájában nincs lapszám. Ezeknél most nincs Cardmarket-ár. 794-nél a TCGplayer-ár jelenik meg (USD), 116-nál semmi.

Ebből **240 lap számít igazán**: ezeknél valamelyik változat 20 € fölött van (114 lapnév-csoport). Köztük vannak népszerű lapok is, pl. Charizard EX XY17/XY29, Mew XY192, Pikachu XY89, Jirachi XY67a, Skyridge Crobat és Kabutops, Unbroken Bonds Gardevoir & Sylveon GX.

## A feladat

A csatolt táblázat minden sora egy lap, ahol nem tudjuk, melyik Cardmarket-termék az övé.
- **„Jelölt Cardmarket-termékek”:** ugyanabban a Cardmarket-kiadásban az azonos nevű termékek, `idProduct – név [támadások] – trend €` formában. A helyes termék általában ezek egyike.
- **A kitöltendő oszlop:** „HELYES idProduct” (sárga). Írd be annak a terméknek az azonosítóját, amelyik a sorban szereplő lap (sorozat + lapszám).
- **„Bizonyosság”:** `biztos` / `valószínű` / `nem tudom`.
- **„Megjegyzés / forrás”:** honnan tudod (pl. a Cardmarket termékoldalán a lapszám, Limitless, pokepricelab).

### Szabályok
1. **Csak akkor írj „biztos”-t,** ha a Cardmarket termékoldalán (vagy megbízható forrásban) látod a lapszámot vagy a lap képét, és az egyezik. Az ár alapján (pl. „a drágább biztos a full art”) legfeljebb „valószínű” lehet.
2. **Ha a helyes termék nincs a jelöltek között** (pl. más kiadásban van a Cardmarketen), írd be azt az `idProduct`-ot, és a megjegyzésbe írd, hogy nem a jelöltek közül való.
3. **Ha egy lapnak nincs külön terméke a Cardmarketen** (két lap tényleg egy terméken osztozik), írd be: `nincs külön termék`.
4. **Két sor ne kapja ugyanazt az `idProduct`-ot,** kivéve a 3. pont esetét.
5. Ha valamit nem tudsz eldönteni, hagyd üresen, vagy írj „nem tudom”-ot. **A rossz párosítás rosszabb, mint a hiányzó**, mert rossz árat mutatna a felhasználónak.

### Hogyan használjuk fel
A kitöltött táblázatból a „biztos” sorok bekerülnek egy kézi párosítási fájlba. A szerver naponta ez alapján adja ezeknek a lapoknak a saját Cardmarket-trendárát. A „valószínű” sorokat Berci átnézi, mielőtt bekerülnek.

Ha több lap van, mint amennyit egyszerre át tudsz nézni, kezdd a legértékesebbekkel (a jelöltek között 100 € feletti trend), és küldd vissza részletekben.
