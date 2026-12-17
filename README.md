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

## Prezzi base (Kassalapp)

- Ogni giorno alle 09:15 UTC `.github/workflows/sync-prezzi.yml` esegue `scripts/sync-prezzi.ts`:
  per le voci nuove cerca su Kassalapp i prodotti (`search_terms` della voce) e li salva in
  `products`; poi scarica i prezzi per catena di tutti i prodotti e salva in `prices`
  (source `api`) il prezzo al kg / l / pz più basso per voce e catena.
  Si lancia anche a mano da Actions; con "ripesca" rifà la ricerca prodotti per tutte le voci.
- Un prodotto sbagliato per una voce: segna come `pinned` quelli giusti, e verranno usati solo quelli.
- Piano Hobby gratuito: 10.000 chiamate/mese, 60/min, solo uso personale. Il sync ne usa ~25 al giorno.
- **Limite noto:** secondo le FAQ di Kassalapp i prezzi di Rema 1000, Kiwi e Coop non sono
  aggiornati. I prezzi API più vecchi di 21 giorni sono mostrati come "vecchio"; gli scontrini
  li sostituiscono sempre.
- Calcoli in `src/domain/prices/` (prezzo base, prezzo vero con bonus, lista divisa per catena con
  la soglia "vale la pena il secondo negozio?" da Impostazioni).

## Esporta prezzi e prezzi della repo

- **Esporta prezzi** (Prezzi, e Scontrini › Importa): scarica `prezzi-AAAA-MM-GG.md` con l'ultimo prezzo
  tuo (fonte `receipt`) per ogni voce e catena, nel formato del resoconto. Si ricarica con
  "Prezzi dai tuoi vecchi scontrini": crea le voci che mancano (unità e categoria sono nel file) e salta i doppioni.
- **Prezzi base della repo**: `src/domain/prices/base/prezzi-base.md`, anonimo (voce, catena, prezzo per
  kg/l/pz, solo il mese). L'app li aggiunge ai prezzi correnti (`withBasePrices` in `src/data/index.ts`)
  solo dove non c'è un tuo scontrino e Kassalapp manca o è più vecchio di 21 giorni; mai scritti nel database.
- Rigenerarlo da un export (sostituisce il file intero; nomi sugli scontrini, giorni, confezioni e note spariscono):

  ```sh
  node --experimental-strip-types --no-warnings scripts/prezzi-base.ts prezzi-AAAA-MM-GG.md
  ```

  Non mettere mai l'export originale nella repo (è pubblica): solo il file generato.

## Backup

- **Dall'app**: Altro › Backup. Scarica tutto in JSON (ripristinabile da lì, anche in un progetto Supabase nuovo: aggiunge o aggiorna, non cancella) oppure gli articoli in CSV per Excel/Numbers.
- **Automatico**: il workflow `backup.yml` ogni lunedì scarica i dati con gli stessi secret del sync prezzi (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DISPENSA_USER_ID`). La repo è pubblica, quindi il file viene caricato come artifact **solo cifrato**: crea una coppia di chiavi con `age-keygen -o dispensa-backup.key` sul tuo computer, metti la riga `public key: age1…` nel secret `BACKUP_AGE_RECIPIENT` e tieni il file `.key` solo per te (per aprire il backup: `age -d -i dispensa-backup.key file.json.age > backup.json`). Senza quel secret il job tocca solo il database, che evita la pausa del piano gratuito, e non carica niente.

## Regole di dominio

- Catene, non filiali: tutti i Rema sono `rema`.
- Si confrontano **voci** generiche (macinato, riso) per prezzo al kg / l / pezzo.
- Il prezzo dello scontrino vince sempre su quello dell'API.
- Il pant (deposito vuoti) non è spesa. Il bonus fedeltà (%) dà il prezzo reale.
