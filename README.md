# reIS — IS MENDELU jednoduše (PWA + lokální proxy)

Moderní, rychlý a responzivní frontend wrapper nad Univerzitním informačním systémem Mendelovy univerzity v Brně (`https://is.mendelu.cz`).

> **Neoficiální studentský projekt.** Není provozováno Mendelovou univerzitou v Brně. Proxy běží lokálně na tvém zařízení — hesla se nikdy neukládají na disk a relace `UISAuth` žije pouze v operační paměti.

## Funkce
- **Rozvrh** — týdenní mřížka (desktop) i denní agenda (mobil), automatické sloučení s přihlášenými zkouškami, indikace lichého/sudého týdne a export do `.ics` kalendáře.
- **Zkoušky (čtení i reálné přihlašování/odhlašování)** — přehled přihlášených, dostupných a blokovaných termínů, kapacity, kolize s rozvrhem, detaily termínu, důvody blokace a **bezpečné přihlášení/odhlášení přímo v IS** (fresh re-check před odesláním, kontrola duplicitního termínu, jediný request bez retry, ověření stavu po akci).
- **Předměty a známky** — e-index, přehled kreditů za období i celé studium, studijní průměr, průběžné body ze cvičení, výsledky e-testů, sylabus a statistiky úspěšnosti.
- **Soubory (`dok_server`)** — procházení složek předmětů a podsložek, inline náhled PDF a přímé autentizované stahování.
- **Odevzdávárny** — otevřené úkoly s odpočtem deadlinu, odevzdané práce s body a přímé odkazy pro odevzdání v IS.
- **Lidé** — vyhledávání vyučujících i studentů, kontakty, kancelář, konzultace a přímý odkaz na Microsoft Teams.
- **Přihlášení** — klasické přihlášení (vč. 2FA SMS/TOTP), vložení cookie `UISAuth` (pro eID/NIA) i **Ukázkový režim (Demo)** bez účtu.
- **PWA** — instalovatelná webová aplikace s tmavým i světlým motivem.

## Spuštění

```bash
pnpm install
pnpm dev
```

- **Frontend (PWA):** `http://localhost:5173` (přístupné i z mobilu v lokální Wi-Fi síti)
- **Lokální proxy server:** `http://localhost:3847`

### Produkční build & spuštění

```bash
pnpm build
pnpm start
```

### Testy & kontrola typů

```bash
pnpm typecheck
pnpm test
```
