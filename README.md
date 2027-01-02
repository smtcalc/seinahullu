# Seinähullu

Ilmainen selaimessa toimiva 2D-pohjapiirustustyökalu: [seinahullu.com](https://seinahullu.com)

Puhdas staattinen sivu (HTML, CSS, JavaScript). Ei palvelinta, evästeitä, analytiikkaa,
kirjautumista eikä ulkoisia kirjastoja. Suunnitelma tallentuu vain selaimen `localStorage`-muistiin
ja käyttäjän itse lataamiin tiedostoihin. Sivun Content-Security-Policy estää yhteydet muualle.

## Käyttö paikallisesti

Avaa `index.html` selaimessa. Asennusta tai käännösvaihetta ei ole.

## Tiedostot

| Tiedosto | Sisältö |
| --- | --- |
| `index.html` | Sivun runko ja valintaikkunat |
| `ohje.html`, `smt-linjan-layout.html` | Käyttöohje ja artikkeli, tyylit tiedostossa `css/sivu.css` |
| `kuvat/`, `esimerkit/` | Artikkelin piirustus, linkkien jakokuva ja ladattava esimerkkiprojekti |
| `robots.txt`, `sitemap.xml` | Hakukoneille. Lisää uusi sivu myös sivukarttaan |
| `css/style.css` | Ulkoasu, teemat, mobiili ja tulostus |
| `js/model.js` | Tietomalli, tiedoston tarkistus, kumoaminen, välitallennus |
| `js/geometry.js` | Seinien liitokset, huoneiden tunnistus ja pinta-alat |
| `js/catalog.js` | Ovet, ikkunat, kalusteet ja esimerkkisuunnitelma |
| `js/treston.js` | Treston ESD -kalusteet: mallit, mitat ja tuotekoodit |
| `js/production.js` | Tuotantotilan merkinnät: lattiaviivat, alueet, lavat ja trukit |
| `js/machines.js` | Elektroniikkatuotannon koneet: mitat, liitännät ja huoltotilat |
| `js/custom.js` | Omat kalusteet ja koneet sekä Omat-kirjasto |
| `js/line.js` | Tuotantolinjat: tarttuminen kuljettimeen, linjan tiedot ja huoltotilojen tarkistus |
| `js/list.js` | Laiteluettelo CSV-tiedostona |
| `js/render.js` | Suunnitelma → SVG (näyttö, vienti ja tulostus) |
| `js/editor.js` | Työkalut, tarttuminen, hiiri, kosketus ja näppäimistö |
| `js/export.js` | JSON-, PNG- ja SVG-tiedostot sekä tulostus |
| `js/ui.js` | Paneelit, valikot ja käynnistys |

Uusi kaluste lisätään `js/catalog.js`-tiedoston `FURNITURE_TYPES`- ja `FURNITURE_GROUPS`-rakenteisiin.

## Projektitiedosto

Mitat ovat senttimetrejä, x kasvaa oikealle ja y alaspäin.

- `walls`: keskilinja `x1, y1, x2, y2` ja `thickness`, myös silloin kun seinä piirrettiin sisämittana
- `openings`: `type`, `wallId`, `pos` (keskikohdan etäisyys seinän alusta), `width`, `flipX`, `flipY`
- `rooms`: `name`, `color` ja piste `x, y`; pinta-ala lasketaan seinien sisäpinnoista
- `furniture`: `type`, `name`, keskipiste `x, y`, koko `w, h`, `rot` asteina, `color` ja Treston-tuotteilla `code`
  - omilla kohteilla lisäksi `shape`, `corner`, `notch` ja koneilla `flow`, `details`, `service`
  - linjakoneilla `rail`, kiinteän kiskon etäisyys etureunasta; ilman sitä käytetään valmistajan mittaa tai arviota
  - pöydillä, joissa on tuolit, `w, h` on pöytälevyn koko ilman tuoleja (tiedostoversiossa 1 tuolit olivat mukana, ja mitat muunnetaan avattaessa)
- `texts`: `x, y, text, size`
- `dims`: `x1, y1, x2, y2` ja sivusiirtymä `offset`
- `lines`: lattiaviiva `x1, y1, x2, y2`, `width`, `color` ja `style` (`solid`, `dashed`, `hazard`)

## Omat-kirjasto

Omat kohteet ovat selaimen `localStorage`-avaimessa `seinahullu.kirjasto`, erillään projektista.
Kirjaston voi viedä tiedostoon ja tuoda toiseen selaimeen (`format: "seinahullu-kirjasto"`).
Tuonti lisää kohteita eikä koskaan korvaa vanhoja.

## Pikanäppäimet

V valitse, S seinä, O ovet ja ikkunat, K kalusteet, H huone, M mittajana, L lattiaviiva, T muistiinpano, P pienennä paneelit, R käännä (sisämittaa piirtäessä seinän puoli),
Ctrl+Z / Ctrl+Y kumoa ja tee uudelleen, Ctrl+D kopioi, Delete poista, nuolet siirrä (Shift = 1 cm),
0 sovita näkyviin, Shift lukitsee suunnan, Alt ohittaa tarttumisen.
