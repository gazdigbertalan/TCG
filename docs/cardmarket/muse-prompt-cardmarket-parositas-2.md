# Muse-nak: Cardmarket-párosítás, 2. kör (Holo Hunter, 2026-12-13)

Másold be Muse-nak egyben, és csatold mellé a `cardmarket-parositas-lista-2.xlsx` fájlt.

---

Köszönjük az első kört! A 183 „biztos” párosítást beépítettük. A szerver naponta ezek alapján adja a lapok saját Cardmarket-trendárát, és a „biztos”-ként megjelölt sorokból egy sem ütközött.

**Ez a maradék: 662 lap.** Ugyanaz a feladat, ugyanazzal a táblázattal és ugyanazokkal a szabályokkal, mint az első körben:
- A sárga oszlopba („HELYES idProduct”) annak a Cardmarket-terméknek az azonosítója kerüljön, amelyik a sorban szereplő lap (sorozat + lapszám).
- **Bizonyosság:** `biztos` csak akkor, ha a Cardmarket termékoldalán vagy megbízható forrásban (pl. binderlist, Limitless, pokepricelab) látszik a lapszám vagy a lap képe. Az ár alapján legfeljebb `valószínű` lehet. Ha nem dönthető el: `nem tudom`, vagy üresen hagyva.
- Ha a helyes termék nincs a jelöltek között, írd be azt az `idProduct`-ot, és jelezd a megjegyzésben.
- Ha a lapnak nincs külön terméke a Cardmarketen: `nincs külön termék`.
- Két sor ne kapja ugyanazt az `idProduct`-ot (kivéve a „nincs külön termék” esetet).
- **A rossz párosítás rosszabb, mint a hiányzó.**

**Amiben ez a kör más:**
- Ezek **olcsóbb lapok**: minden változatuk 20 € alatti, a legtöbb 5 € alatti. Főleg régi sorozatok (Team Magma vs Team Aqua, Sandstorm, Arceus, Primal Clash) és **edzőpaklik** (BW/HS trainer kit).
- **Az edzőpaklik lapjainak** a Cardmarketen gyakran nincs külön terméke, vagy egy másik kiadás termékeként szerepelnek. Ilyenkor a „nincs külön termék” is jó válasz.
- **Sorrend:** haladj sorozatonként, és küldd vissza részletekben, amikor egy-egy sorozattal végeztél. Ugyanúgy, mint legutóbb, egy JSON-ban a „biztos” párosításokkal (`TCGdex azonosító → idProduct`) és a kitöltött táblázattal.

Ha a régi sorozatoknál nem találsz megbízható forrást a lapszámhoz, ne erőltesd: a „nem tudom” teljesen rendben van. Ezeknél a lapoknál a TCGplayer-ár már most is megjelenik helyette.
