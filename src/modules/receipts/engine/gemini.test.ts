import { expect, test } from 'vitest'
import { fromGemini, GEMINI_MODEL, readWithGemini } from './gemini'

const sample = {
  chain: 'REMA 1000', date: '2026-12-15', time: '18:22', total: 64.7,
  lines: [
    { name: 'KJØTTDEIG 400G', kind: 'item', amount: 39.9 },
    { name: 'COLA 0,5L', kind: 'item', amount: 22.8, qty: 1 },
    { name: 'PANT', kind: 'pant', amount: 2 },
  ],
}

test('fromGemini dà la stessa forma del parser', () => {
  const r = fromGemini(sample)
  expect(r).toMatchObject({ chainId: 'rema', computedTotal: 64.7, totalMatches: true, pantPaid: 2, source: 'gemini' })
})

test('readWithGemini: chiave nell\'header, foto inline, JSON letto', async () => {
  let call: { url: string; init: RequestInit } | undefined
  const fake = (async (url: string, init: RequestInit) => {
    call = { url, init }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(sample) }] } }] }))
  }) as unknown as typeof fetch
  const r = await readWithGemini(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), { apiKey: 'k', fetch: fake })
  expect(call!.url).toMatch(new RegExp(`${GEMINI_MODEL}:generateContent$`))
  expect((call!.init.headers as Record<string, string>)['x-goog-api-key']).toBe('k')
  expect(JSON.parse(call!.init.body as string).contents[0].parts[0].inline_data.data).toBe('AQID')
  expect(r.lines).toHaveLength(3)
})

test('limite gratuito e chiave mancante', async () => {
  const fake = (async () => new Response('', { status: 429 })) as unknown as typeof fetch
  await expect(readWithGemini(new Blob(['x']), { apiKey: 'k', fetch: fake })).rejects.toMatchObject({ code: 'rate_limited' })
  await expect(readWithGemini(new Blob(['x']), { apiKey: '' })).rejects.toMatchObject({ code: 'no_key' })
})
