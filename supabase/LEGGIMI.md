# Supabase per Dispensa (piano gratuito)

## Da fare una volta, circa 10 minuti

1. Su <https://supabase.com> crea un progetto, regione **Central EU (Frankfurt)** o
   **North EU (Stockholm)**. Il piano gratuito basta (si mette in pausa dopo una settimana
   senza uso: basta riaprire l'app/dashboard per risvegliarlo).
2. **SQL Editor › New query**: incolla ed esegui, in ordine, tutti i file di `migrations/`
   (`0001_schema_base.sql`, `0002_dati_iniziali.sql`, … fino all'ultimo, oggi `0009_soldi.sql`;
   `0007_permessi.sql` dà i permessi alle API: senza, i progetti Supabase nuovi rispondono "permission denied";
   `0008_sicurezza.sql` lascia entrare solo te). Dopo `0009_soldi.sql` esegui la query di verifica dei permessi
   che trovi in testa al file: deve uscire una sola funzione, `ingest_payment`. Le migrazioni future hanno il numero
   successivo: si eseguono solo quelle nuove.
3. **Authentication › Users › Add user › Create new user**: la tua email e una password,
   spunta **Auto Confirm User**.
4. **Authentication › Sign In / Providers**: disattiva **Allow new users to sign up**.
   Importante: la chiave publishable è nel JavaScript del sito, quindi con la registrazione aperta
   chiunque può crearsi un account. `0008_sicurezza.sql` lascia comunque entrare solo te
   (`private.owner`), ma è meglio chiudere anche la porta.
5. **Project Settings › API Keys**: copia **Project URL** e la chiave **anon / publishable**.
   Vanno su GitHub: repo › Settings › Secrets and variables › Actions › **Variables**:
   `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. Mai la `service_role` nell'app.
6. Solo per l'aggiornamento automatico dei prezzi (modulo prezzi, cron su Actions):
   repo › Secrets › **Secrets**: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DISPENSA_USER_ID`
   (il tuo id da Authentication › Users) e `KASSAL_API_KEY` (gratis su
   <https://kassal.app/profil/api>, piano Hobby). Vedi "Prezzi base" nel README.

## Cosa c'è nel database

| Tabella | A cosa serve |
|---|---|
| `chains` | Catene (Rema 1000, Kiwi, …), id testuale (`rema`), colore, programma fedeltà, codice Kassalapp. Condivisa, sola lettura. |
| `categories` | Categorie (carne, latticini, …). Condivisa, sola lettura. |
| `items` | **Voci** generiche (macinato, riso): l'unità di confronto, con unità `kg`/`l`/`pz`. |
| `products` | Prodotti concreti (marca, EAN, formato, marca del distributore) che appartengono a una voce. |
| `item_mappings` | "Questa riga di scontrino = questa voce": confermato una volta, poi ricordato (per catena o ovunque). |
| `receipts` / `receipt_lines` | Scontrini e righe. `is_pant` = deposito vuoti (non è spesa); `receipts.pant` = buono vuoti usato. |
| `prices` | Prezzi osservati, fonte `api` o `receipt`, con `price_per_unit` (NOK/kg, /l, /pz). |
| `flatmates` / `line_shares` | Coinquilini e quote delle righe condivise. |
| `user_settings` | Budget, soglia "secondo negozio", gestione pant. |
| `loyalty_settings` | % di bonus per programma (Trumf, Æ, Coop). |
| `payments` | Scheda Soldi: ogni spesa, arrivata da sola da Apple Pay (Comando Rapido) o aggiunta a mano. `receipt_id` = scontrino abbinato (non si conta due volte). |
| `merchant_rules` | "Questo negozio = questa categoria", imparato dalle tue correzioni. |
| `private.payment_tokens` | Chiavi dei dispositivi per i pagamenti automatici: solo l'impronta sha256, schema non esposto. |
| bucket `receipts` | Foto degli scontrini, private, in `<id utente>/<id scontrino>.jpg`. |

Funzioni: `ingest_payment` è l'unica chiamabile senza login (ruolo anon): con una chiave valida imbuca un pagamento e non restituisce niente.

Viste: `v_product_prices` (ultimo prezzo per prodotto e catena, per le alternative più economiche), `v_line_spend` (spesa vera per riga: senza pant, al netto del bonus) e
`v_current_prices` (per voce e catena: l'ultimo prezzo da scontrino vince sempre su quello API).

Ogni tabella personale ha `user_id` (di default `auth.uid()`) e RLS: si vede solo il proprio.
Le migrazioni sono provate in CI su un Postgres in memoria (`supabase/test/`).
