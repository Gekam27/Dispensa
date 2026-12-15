// "Condividi → Dispensa": su Android l'app installata compare nel menu Condividi delle app Trumf, Coop, Rema/Æ,
// del lettore PDF e della galleria. Il service worker riceve il file (POST del manifest share_target),
// lo parcheggia nella Cache del browser e apre #/scontrini/nuovo?condiviso=1, dove l'app lo legge.
// Questo file gira sia nel service worker sia nell'app: usa solo Cache Storage e fetch.

export const SHARE_ACTION = 'condividi-scontrino'
const CACHE = 'dispensa-condivisi'
const TEXT = 'condiviso/testo'
const fileKey = (i: number) => `condiviso/file-${i}`

/** È la richiesta del menu Condividi? */
export const isShareRequest = (req: Request) => req.method === 'POST' && new URL(req.url).pathname.endsWith(`/${SHARE_ACTION}`)

/** Service worker: salva quanto condiviso e rimanda all'app (303, così il POST non si ripete). */
export async function handleShare(req: Request, scope: string): Promise<Response> {
  const cache = await caches.open(CACHE)
  for (const k of await cache.keys()) await cache.delete(k)
  try {
    const form = await req.formData()
    const files = form.getAll('file').filter((f): f is File => typeof f !== 'string')
    await Promise.all(files.map((f, i) => cache.put(fileKey(i), new Response(f, {
      headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name) },
    }))))
    const text = ['title', 'text', 'url'].map((k) => form.get(k)).filter((v): v is string => typeof v === 'string' && !!v.trim()).join('\n')
    if (text) await cache.put(TEXT, new Response(text, { headers: { 'content-type': 'text/plain' } }))
  } catch {
    /* niente di leggibile: l'app mostrerà "niente da importare" */
  }
  return Response.redirect(new URL('./#/scontrini/nuovo?condiviso=1', scope).href, 303)
}

/** App: prende (e cancella) quanto condiviso. */
export async function takeShared(): Promise<{ files: File[]; text: string | null }> {
  if (typeof caches === 'undefined') return { files: [], text: null }
  const cache = await caches.open(CACHE)
  const files: File[] = []
  for (let i = 0; ; i++) {
    const res = await cache.match(fileKey(i))
    if (!res) break
    const name = decodeURIComponent(res.headers.get('x-name') ?? `condiviso-${i}`)
    files.push(new File([await res.blob()], name, { type: res.headers.get('content-type') ?? '' }))
  }
  const t = await cache.match(TEXT)
  const text = t ? await t.text() : null
  await caches.delete(CACHE)
  return { files, text }
}

/** iPhone, Comandi Rapidi: indirizzo da mettere in "Apri URL" (finisce con testo=, poi il testo codificato). */
export const shortcutUrl = (href = typeof location === 'undefined' ? '' : location.href) => `${href.split('#')[0]}#/scontrini/nuovo?testo=`
