// Copia in public/tesseract/ i file dell'OCR (worker, motore wasm, lingue nor+eng) da node_modules,
// così l'app non dipende da un CDN e funziona anche installata. La cartella è esclusa dal precache e da git.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const out = 'public/tesseract'
mkdirSync(out, { recursive: true })
const copy = (from, name = from.split('/').pop()) => {
  if (!existsSync(from)) throw new Error(`Manca ${from}: esegui npm install`)
  cpSync(from, join(out, name))
}

copy('node_modules/tesseract.js/dist/worker.min.js')
const core = 'node_modules/tesseract.js-core'
for (const f of readdirSync(core)) if (/^tesseract-core.*-lstm\.wasm\.js$/.test(f)) copy(join(core, f))
for (const lang of ['nor', 'eng']) copy(`node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`)
console.log(`OCR pronto in ${out}`)
