import type { Pack } from './model'
let cached: Promise<Pack> | undefined
async function bytes(u: string) {
  const r = await fetch(u)
  if (!r.ok) throw new Error(`${u}: ${r.status}`)
  const b = new Uint8Array(await r.arrayBuffer())
  // Some servers decompress .gz on the way out, so check the gzip signature first.
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b.buffer
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
export const loadPack = () => cached ??= (async () => {
  const j = (n: string) => fetch(`./data/${n}.json`).then(r => { if (!r.ok) throw new Error(`${n}: ${r.status}`); return r.json() })
  const [manifest, roads, places, traffic, factors, c, b] = await Promise.all([j('manifest'), j('roads'), j('places'), j('traffic'), j('factors'), bytes('./data/cover.bin.gz'), bytes('./data/biomass.bin.gz')])
  return { manifest, roads, places, traffic, factors, cover: new Uint8Array(c), biomass: new Uint16Array(b) }
})()
