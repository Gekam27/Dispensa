// @vitest-environment node
import { afterEach, expect, test, vi } from 'vitest'
import { handleShare, isShareRequest, shortcutUrl, takeShared } from './shareTarget'

/** Cache Storage finta in memoria (jsdom non ce l'ha). */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>()
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const m = stores.get(name)!
    return {
      put: async (k: string, r: Response) => void m.set(k, r),
      match: async (k: string) => m.get(k)?.clone(),
      keys: async () => [...m.keys()],
      delete: async (k: string) => m.delete(k),
    }
  }
  return { open, delete: async (name: string) => stores.delete(name) }
}

afterEach(() => vi.unstubAllGlobals())

test('menu Condividi: il PDF passa dal service worker all\'app', async () => {
  vi.stubGlobal('caches', fakeCaches())
  const form = new FormData()
  form.append('file', new File(['%PDF-1.4 finto'], 'Kvittering Kiwi.pdf', { type: 'application/pdf' }))
  form.append('title', 'Kvittering')
  const req = new Request('https://x.github.io/dispensa/condividi-scontrino', { method: 'POST', body: form })
  expect(isShareRequest(req)).toBe(true)
  expect(isShareRequest(new Request('https://x.github.io/dispensa/condividi-scontrino'))).toBe(false)

  const res = await handleShare(req, 'https://x.github.io/dispensa/')
  expect(res.status).toBe(303)
  expect(res.headers.get('location')).toBe('https://x.github.io/dispensa/#/scontrini/nuovo?condiviso=1')

  const got = await takeShared()
  expect(got.files.map((f) => [f.name, f.type])).toEqual([['Kvittering Kiwi.pdf', 'application/pdf']])
  expect(await got.files[0].text()).toBe('%PDF-1.4 finto')
  expect(got.text).toBe('Kvittering')
  expect(await takeShared()).toEqual({ files: [], text: null }) // letto una volta sola
})

test('indirizzo per Comandi Rapidi', () => {
  expect(shortcutUrl('https://x.github.io/dispensa/#/scontrini')).toBe('https://x.github.io/dispensa/#/scontrini/nuovo?testo=')
})
