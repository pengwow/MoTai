/**
 * Publish desk render harness.
 *
 * Mounts the real `MotaiPanel` (so the project view behind the modal is real) and
 * then overlays the publish desk prototype. Query:
 *   tab=plan|queue|ledger|settings   which tab opens
 *   dark=1                           host dark theme attribute
 *
 * The panel only talks to `api-stub.ts`; the prototype reads no host data.
 */
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { MotaiPanel } from '../../src/client/panel'
import { zh } from '../../src/client/i18n'
import type { ClientContext } from '../../src/client/ctx'
import { PublishDeskDemo, type Tab } from './publish-desk'

const query = (window as unknown as { __HARNESS_QUERY__?: string }).__HARNESS_QUERY__ ?? ''
const params = new URLSearchParams(query)

try {
  localStorage.removeItem('motai.memory.v1')
} catch {
  // A harness page does not need storage at all.
}

if (params.get('dark') === '1') document.body.setAttribute('data-ds-dark-theme', '')

const translate = (key: string): string => zh[key] ?? key

const ctx = {
  locale: {
    register: () => () => undefined,
    bind: () => translate,
    subscribe: () => () => undefined,
    getLocale: () => ({ id: 'zh' }),
  },
  slots: { inject: () => () => undefined, register: () => () => undefined },
  layout: { selectPanel: () => undefined },
  get: () => undefined,
  effect: (run: () => void) => {
    run()
    return () => undefined
  },
} as unknown as ClientContext

const host = document.getElementById('root')
if (host) {
  createRoot(host).render(<MotaiPanel ctx={ctx} />)
}

// Open the first book so the modal sits over the real writing desk, not the shelf.
window.setTimeout(() => {
  const card = document.querySelector('.motai-book') as HTMLElement | null
  card?.click()
}, 500)

// Overlay after the project view has committed.
window.setTimeout(() => {
  const layer = document.createElement('div')
  layer.id = 'publish-demo-layer'
  document.body.appendChild(layer)
  const tab = (params.get('tab') ?? 'queue') as Tab
  createRoot(layer).render(<PublishDeskDemo initialTab={tab} />)
}, 1600)
