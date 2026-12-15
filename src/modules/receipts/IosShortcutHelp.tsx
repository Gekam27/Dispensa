// iPhone: Safari non supporta il menu Condividi per le app web. Si passa da Comandi Rapidi, che estrae il testo
// (dal PDF senza OCR, dagli screenshot con il Testo attivo di iOS) e lo copia, oppure lo manda a Dispensa con un link.

import { shortcutUrl } from './shareTarget'

export function IosShortcutHelp() {
  const url = shortcutUrl()
  return (
    <div className="stack">
      <p><strong>iPhone</strong> (con l'app Comandi Rapidi, una volta sola):</p>
      <ol className="share-steps">
        <li>Nuovo comando rapido, chiamalo «Dispensa». In ⓘ Dettagli attiva <em>Mostra nel foglio di condivisione</em> e lascia PDF, Immagini e Testo.</li>
        <li>Aggiungi <em>Ottieni testo da PDF</em> con «Input comando rapido». Per gli screenshot fanne una copia con <em>Estrai testo dall'immagine</em> al suo posto.</li>
        <li>Aggiungi <em>Copia negli appunti</em> e poi <em>Mostra notifica</em> «Apri Dispensa e tocca Incolla».</li>
      </ol>
      <p>Poi, dallo scontrino nell'app Trumf, Coop o Rema: Condividi → Dispensa, apri Dispensa e tocca <strong>📋 Incolla il testo dello scontrino</strong>.</p>
      <p className="muted">
        Se usi Dispensa da Safari (non dall'icona sulla Home), al posto degli ultimi due passi puoi mettere <em>Codifica URL</em> e
        <em> Apri URL</em> con questo indirizzo seguito dal testo codificato:
      </p>
      <code className="share-url">{url}</code>
      {typeof navigator !== 'undefined' && navigator.clipboard && (
        <button className="btn" onClick={() => void navigator.clipboard.writeText(url)}>Copia indirizzo</button>
      )}
    </div>
  )
}
