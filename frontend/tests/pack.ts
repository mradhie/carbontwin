import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import type { Pack } from '../src/core/model'
const f = (n: string) => new URL(`../public/data/${n}`, import.meta.url)
const j = (n: string) => JSON.parse(readFileSync(f(n + '.json'), 'utf8')), z = (n: string) => new Uint8Array(gunzipSync(readFileSync(f(n))))
export const raw = f
export const pack = (): Pack => ({ manifest: j('manifest'), roads: j('roads'), places: j('places'), traffic: j('traffic'), factors: j('factors'), cover: z('cover.bin.gz'), biomass: new Uint16Array(z('biomass.bin.gz').buffer) })
