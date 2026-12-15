// OCR nel browser con Tesseract.js: gratis, gira sul telefono, la foto non esce dal dispositivo.
// Worker, motore wasm e lingue sono copiati in public/tesseract/ (scripts/copy-tesseract.mjs): niente CDN,
// fuori dal precache, si scaricano al primo scontrino e poi li tiene la cache del browser.
import type { OcrLine } from './parse'

type Worker = import('tesseract.js').Worker
let workerPromise: Promise<Worker> | null = null

const assets = () => `${import.meta.env.BASE_URL}tesseract/`

/** Worker condiviso, norvegese + inglese ("nor" conosce æ/ø/å, "eng" aiuta con le marche). */
export function getWorker(onProgress?: (p: number) => void): Promise<Worker> {
  workerPromise ??= (async () => {
    const { createWorker } = await import('tesseract.js')
    const base = new URL(assets(), location.href).href
    const worker = await createWorker('nor+eng', 1, {
      workerPath: `${base}worker.min.js`,
      corePath: base,
      langPath: base,
      logger: (m) => onProgress && m.status === 'recognizing text' && onProgress(m.progress),
    })
    await worker.setParameters({
      tessedit_pageseg_mode: '6' as never, // un blocco di testo uniforme: la colonna dello scontrino
      preserve_interword_spaces: '1', // tiene lo spazio tra nome e prezzo
    })
    return worker
  })().catch((e) => {
    workerPromise = null
    throw e
  })
  return workerPromise
}

export async function terminateWorker() {
  if (!workerPromise) return
  const w = await workerPromise
  workerPromise = null
  await w.terminate()
}

/**
 * Scala di grigi, contrasto, soglia locale (Bradley). Gli scontrini termici sono sbiaditi e curvi:
 * conta più questo del motore OCR. Lavora in place su dati RGBA.
 */
export function binarize(data: Uint8ClampedArray, w: number, h: number, { window = 0.06, t = 0.12 } = {}) {
  const n = w * h
  const gray = new Uint8ClampedArray(n)
  let lo = 255
  let hi = 0
  for (let i = 0; i < n; i++) {
    const g = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8
    gray[i] = g
    if (g < lo) lo = g
    if (g > hi) hi = g
  }
  const range = Math.max(1, hi - lo)
  for (let i = 0; i < n; i++) gray[i] = ((gray[i] - lo) * 255) / range

  const W = w + 1
  const integral = new Float64Array(W * (h + 1))
  for (let y = 1; y <= h; y++) {
    let row = 0
    for (let x = 1; x <= w; x++) {
      row += gray[(y - 1) * w + (x - 1)]
      integral[y * W + x] = integral[(y - 1) * W + x] + row
    }
  }
  const r = Math.max(4, Math.round((w * window) / 2))
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r)
    const y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r)
      const x1 = Math.min(w, x + r + 1)
      const sum = integral[y1 * W + x1] - integral[y0 * W + x1] - integral[y1 * W + x0] + integral[y0 * W + x0]
      const v = gray[y * w + x] * (x1 - x0) * (y1 - y0) <= sum * (1 - t) ? 0 : 255
      const k = (y * w + x) * 4
      data[k] = data[k + 1] = data[k + 2] = v
      data[k + 3] = 255
    }
  }
  return data
}

/** Solo scala di grigi, in place. */
export function grayscale(data: Uint8ClampedArray) {
  for (let k = 0; k < data.length; k += 4) data[k] = data[k + 1] = data[k + 2] = (data[k] * 77 + data[k + 1] * 150 + data[k + 2] * 29) >> 8
  return data
}

/** Prepara la foto: larghezza ~1400 px, poi binarizza. */
export async function preprocess(photo: Blob, targetWidth = 1400): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(photo)
  const scale = Math.min(1, targetWidth / bmp.width) // solo rimpicciolire: ingrandire e poi binarizzare ingrassa le cifre (0 → 6)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  // Foto vera (larga): soglia locale, regge ombre e carta sbiadita. Immagine piccola/pulita (screenshot, scansione):
  // solo grigi, la soglia su pochi pixel ingrassa le cifre e Tesseract binarizza già da sé.
  if (bmp.width >= 1000) binarize(img.data, canvas.width, canvas.height)
  else grayscale(img.data)
  ctx.putImageData(img, 0, 0)
  bmp.close()
  return canvas
}

interface TessLine { text: string; confidence: number }
interface TessData { text: string; confidence: number; blocks?: { paragraphs?: { lines?: TessLine[] }[] }[] | null }

/** Righe con confidenza dall'albero blocks > paragraphs > lines di Tesseract.js. */
export function linesFrom(data: TessData): OcrLine[] {
  const out: OcrLine[] = []
  for (const b of data.blocks ?? []) for (const p of b.paragraphs ?? []) for (const l of p.lines ?? []) out.push({ text: l.text.replace(/\n$/, ''), confidence: l.confidence })
  if (!out.length && data.text) for (const text of data.text.split('\n')) out.push({ text, confidence: data.confidence })
  return out
}

/** OCR di una foto di scontrino. */
export async function recognize(photo: Blob, opts: { onProgress?: (p: number) => void; worker?: Worker } = {}) {
  const worker = opts.worker ?? (await getWorker(opts.onProgress))
  const input = await preprocess(photo)
  const { data } = await worker.recognize(input, {}, { text: true, blocks: true })
  return { text: data.text, lines: linesFrom(data as unknown as TessData), confidence: (data.confidence ?? 0) / 100 }
}
