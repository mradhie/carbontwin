import { analyse } from '../engine/demoEngine'
import type { DemoData } from '../types'
let data: DemoData
self.onmessage = (e: MessageEvent) => {
  const { id, type, payload } = e.data
  if (type === 'init') { data = payload; return }
  try { self.postMessage({ id, ok: analyse(data, payload) }) } catch (x) { self.postMessage({ id, error: (x as Error).message }) }
}
