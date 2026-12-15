# Dispensa

App personale (PWA installabile, mobile-first) per tenere traccia della spesa fatta a mano
in negozio e capire quale catena norvegese costa meno per cosa. Gli scontrini si
fotografano, i prezzi pagati diventano il riferimento, un'API gratuita dà la base.

Tutto gratuito: GitHub Pages + Supabase (piano free), OCR nel browser.

## Avvio

```bash
npm install
npm run dev        # senza .env: modalità demo con dati di prova in memoria
npm test           # test unitari + migrazioni SQL su Postgres in memoria (PGlite)
npm run build
```

Per usare Supabase in locale: copia `.env.example` in `.env.local` e riempilo.
Configurazione del database: [supabase/LEGGIMI.md](supabase/LEGGIMI.md).

## Pubblicazione

Ogni push su `main` pubblica su GitHub Pages (`.github/workflows/pages.yml`).
Una volta: repo › Settings › Pages › Source: **GitHub Actions**, e le due variabili
`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in Settings › Secrets and variables › Actions › Variables.

## Struttura

```
src/
  app/          shell: App (HashRouter, login, barra schede), contratto e registro dei moduli
  auth/         accesso Supabase (un solo utente, email + password)
  data/         UNICO accesso ai dati: types.ts (specchio dello schema), source.ts (interfaccia
                DataSource), supabaseSource.ts, memorySource.ts (demo/test), seed.ts, index.ts → getData()
  domain/       funzioni pure e testate: rawKey (normalizza righe), parseSize/pricePerUnit,
                bonus fedeltà, pant, prezzi da scontrino
  pages/        pagine della shell: Home (mese + budget), Impostazioni
  modules/      una cartella per area di lavoro (vedi sotto)
  ui/           componenti e hook condivisi (useAsync, TabBar, Placeholder)
  theme/        tokens.css (colori, misure, tema scuro) + base.css
  sw/           service worker (precache: l'app si apre offline)
supabase/
  migrations/   SQL numerato, da eseguire in ordine (0001_, 0002_, …)
  test/         prova le migrazioni + RLS con PGlite e un finto Supabase
```

## Moduli

Ogni area vive in `src/modules/<nome>/` ed esporta da `index.tsx` un `AppModule`
(`src/app/module.ts`): le sue rotte e, se serve, una scheda nella barra in basso.
Si registra in `src/app/modules.ts`.

| Modulo | Cartella | Rotte | Cosa fa |
|---|---|---|---|
| Scontrini | `modules/receipts` | `#/scontrini`, `#/scontrini/nuovo` | foto → OCR (Tesseract.js) → parser per catena → correzione → abbinamento voci → salvataggio |
| Prezzi | `modules/prices` | `#/prezzi` | prezzi base da API gratuita (Kassalapp), dove costa meno, lista spesa divisa per catena |
| Dashboard | `modules/dashboard` | `#/statistiche` | spesa per settimana/mese/catena/categoria, storico, grafici prezzi |

Regole per chi scrive un modulo:

- I dati si leggono e scrivono solo con `getData()` da `src/data` (mai `supabase` diretto
  nei componenti): così l'app funziona anche in demo e nei test.
- Un cambio di schema = nuova migrazione `supabase/migrations/000N_…sql` + aggiornamento di
  `src/data/types.ts` (+ `memorySource.ts` se tocca una vista) + un test in `supabase/test/`.
- Calcoli (prezzi al kg, bonus, pant…) in `src/domain/` con il loro test.
- File pesanti caricati al primo uso (es. dati OCR) sotto `public/tesseract/`: sono esclusi
  dalla cache offline.

## Regole di dominio

- Catene, non filiali: tutti i Rema sono `rema`.
- Si confrontano **voci** generiche (macinato, riso) per prezzo al kg / l / pezzo.
- Il prezzo dello scontrino vince sempre su quello dell'API.
- Il pant (deposito vuoti) non è spesa. Il bonus fedeltà (%) dà il prezzo reale.
