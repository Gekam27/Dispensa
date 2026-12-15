# Motore scontrini

Foto → OCR → righe → voci → correzione → salvataggio. Tutto gratis e sul telefono; Gemini solo se lo attivi tu.

| File | Cosa fa |
|---|---|
| `ocr.ts` | Tesseract.js (nor+eng) nel browser. Foto grandi: soglia locale contro ombre e carta sbiadita; immagini piccole: solo grigi. File OCR in `public/tesseract/` (copiati da `npm run ocr:assets`, nessun CDN). |
| `chains.ts` | Riconosce la catena dall'intestazione (id della tabella `chains`). "Coop" da solo resta da scegliere. |
| `parse.ts` | Righe norvegesi: `2 X 12,90`, `0,842 kg x 24,90 kr/kg`, sconti (rabatt, Kiwi Pluss, Æ, medlemsrabatt), pant (deposito) e pantelapp (buono vuoti), totale, data. Errori OCR tipici (O/0). |
| `mapping.ts` | Proposta di voce: abbinamento ricordato → parole già confermate (anche con errori OCR, ogni catena) → dizionario norvegese → voce in italiano. |
| `review.ts` | Stato della schermata di correzione (modifica, togli, aggiungi, conferma, differenza col totale) e righe per `saveReceipt`. |
| `gemini.ts` | Riserva facoltativa: piano gratuito di Gemini con la chiave dell'utente, stessa forma del parser. |

Pant: il deposito è una riga `is_pant` (non è spesa), il buono vuoti va in `receipts.pant`, gli sconti finiscono
dentro `line_total` dell'articolo (`discount` è solo informativo).

Gli scontrini in `fixtures/` sono ricostruiti a mano sul formato delle catene: quando arrivano foto vere,
aggiungile come nuovi casi di test (`<catena>-N.txt` con il testo OCR).
