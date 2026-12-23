import { expect, it } from 'vitest'
import { fetchLive, LIVE_ROADS, samplePoints } from '../src/core/live'
import { analyse } from '../src/core/model'
import { pack } from './pack'
const p = pack(), r = analyse(p, p.places.find(x => x.id === 'skudai')!.geometry, { year: 2025, speed: 40 })
const reply = (status: number, body = {}) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
it('samples a limited number of different roads that have a volume', () => { const s = samplePoints(r); expect(s.length).toBeGreaterThan(0); expect(s.length).toBeLessThanOrEqual(LIVE_ROADS); expect(new Set(s.map(x => x.name)).size).toBe(s.length) })
it('reads speeds', async () => { const s = await fetchLive(r, 'k', reply(200, { flowSegmentData: { currentSpeed: 31, freeFlowSpeed: 60, confidence: 1 } })); expect(s[0].speed).toBe(31) })
it('reports a rejected key and a used-up limit, and skips missing roads', async () => { await expect(fetchLive(r, 'k', reply(403))).rejects.toThrow('key'); await expect(fetchLive(r, 'k', reply(429))).rejects.toThrow('limit'); expect(await fetchLive(r, 'k', reply(404))).toEqual([]) })
