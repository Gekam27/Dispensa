// Scontrini digitali in PDF (app Trumf, Coop, Rema/Æ, e-post): il testo c'è già nel file, niente OCR.
// pdf.js dà pezzi di testo con la loro posizione; qui li rimettiamo in righe come le stampa lo scontrino.

export interface PdfTextItem {
  str: string
  /** Matrice pdf.js [a, b, c, d, x, y]. */
  transform: number[]
  width: number
  height?: number
}

/**
 * Pezzi di testo di una pagina → righe, dall'alto in basso. Pezzi con la stessa altezza (tolleranza metà carattere)
 * finiscono sulla stessa riga, da sinistra a destra; uno spazio largo tra due pezzi diventa due spazi, così
 * "KJØTTDEIG 400G" e "39,90" restano separati come sulla carta.
 */
export function textLinesFromItems(items: PdfTextItem[]): string[] {
  const parts = items
    .filter((i) => i.str.trim())
    .map((i) => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.height ?? i.transform[3]) || 10 }))
  parts.sort((a, b) => b.y - a.y || a.x - b.x)
  const rows: (typeof parts)[] = []
  for (const p of parts) {
    const row = rows[rows.length - 1]
    if (row && Math.abs(row[0].y - p.y) <= Math.max(2, Math.min(row[0].h, p.h) / 2)) row.push(p)
    else rows.push([p])
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x)
    let out = ''
    let end = -Infinity
    for (const p of row) {
      const gap = p.x - end
      if (out) out += gap > p.h * 0.8 ? '  ' : gap > p.h * 0.1 ? ' ' : ''
      out += p.s
      end = p.x + p.w
    }
    return out.replace(/\s+$/, '')
  }).filter(Boolean)
}

/** Testo di tutte le pagine di un PDF. pdf.js si carica solo qui (non pesa sull'avvio dell'app). */
export async function extractPdfText(file: Blob): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    // Un PDF arriva da fuori (menu Condividi): niente moduli XFA (form dinamici), solo il testo.
    enableXfa: false,
  })
  const doc = await task.promise
  try {
    const lines: string[] = []
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p)
      const content = await page.getTextContent()
      lines.push(...textLinesFromItems(content.items.filter((i): i is PdfTextItem & typeof i => 'str' in i)))
    }
    return lines
  } finally {
    void task.destroy()
  }
}
