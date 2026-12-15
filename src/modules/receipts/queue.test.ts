import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { memorySource } from '../../data/memorySource'
import type { ReviewState } from './engine'
import { enqueuePhoto, enqueueReviewed, flushQueue, isOfflineError, listQueue, removeQueued } from './queue'

const review = { receipt: { lines: [] }, items: {}, toCheck: [], canSave: true, blockers: [] } as unknown as ReviewState

describe('coda offline', () => {
  it('tiene foto e scontrini corretti, e invia questi ultimi', async () => {
    const p = await enqueuePhoto(new Blob(['x'], { type: 'image/jpeg' }))
    await enqueueReviewed(review, null, 'testo')
    expect((await listQueue()).map((e) => e.kind)).toEqual(['photo', 'reviewed'])

    const save = vi.fn().mockResolvedValue({})
    expect(await flushQueue(memorySource(), save)).toBe(1)
    expect(save).toHaveBeenCalledWith(expect.anything(), review, null, 'testo')
    expect((await listQueue()).map((e) => e.kind)).toEqual(['photo'])
    await removeQueued(p.id)
    expect(await listQueue()).toEqual([])
  })

  it('se manca la rete lascia tutto in coda', async () => {
    await enqueueReviewed(review, null, null)
    const save = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await flushQueue(memorySource(), save)).toBe(0)
    expect(await listQueue()).toHaveLength(1)
    expect(isOfflineError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isOfflineError(new Error('violates check constraint'))).toBe(false)
  })
})
