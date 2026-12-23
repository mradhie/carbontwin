import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { analyse, project } from '../src/engine/demoEngine'
import { demo } from './load'

const fx = JSON.parse(readFileSync(new URL('./parity.json', import.meta.url), 'utf8'))
/** Every number except map geometry must agree to 1e-6 relative (1e-7 absolute near zero). */
function same(a: any, b: any, path = ''): void {
  if (typeof b === 'number') {
    expect(typeof a, path).toBe('number')
    if (Math.abs(a - b) > Math.max(1e-7, 1e-6 * Math.abs(b))) throw new Error(`${path}: browser ${a}, backend ${b}`)
  } else if (Array.isArray(b)) { expect(a?.length, path).toBe(b.length); b.forEach((x, i) => same(a[i], x, `${path}[${i}]`)) }
  else if (b && typeof b === 'object') for (const k of Object.keys(b)) { if (k !== 'geometry' && k !== 'engine') same(a?.[k], b[k], `${path}.${k}`) }
  else expect(a, path).toEqual(b)
}
fx.cases.forEach((c: any, i: number) => it(`matches the backend, case ${i}: ${c.request.traffic_mode}`, () => same(analyse(demo, c.request, Date.parse(fx.now)), c.result)))
it('matches the backend scenario', () => same(project(fx.cases[1].result, fx.scenario.settings, demo.factors.carbon).years, fx.scenario.result.years))
