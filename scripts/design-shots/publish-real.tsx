/**
 * Real publish desk render harness.
 *
 * Mounts the actual `MotaiPanel`, opens the first book, then opens the real
 * `PublishDesk` through the book header's `⋯` menu. This is the screenshot path
 * for the implemented desk (the prototype lives in `publish-harness.tsx`).
 *
 * Query: tab=queue|plan|ledger|settings, dark=1
 */
import { createRoot } from 'react-dom/client'
import { MotaiPanel } from '../../src/client/panel'
import { zh } from '../../src/client/i18n'
import type { ClientContext } from '../../src/client/ctx'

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
if (host) createRoot(host).render(<MotaiPanel ctx={ctx} />)

const pressText = (selector: string, text: string): boolean => {
  const node = Array.from(document.querySelectorAll<HTMLElement>(selector)).find((item) =>
    (item.textContent ?? '').replace(/\s+/g, ' ').trim().includes(text),
  )
  node?.click()
  return Boolean(node)
}

window.setTimeout(() => {
  ;(document.querySelector('.motai-book') as HTMLElement | null)?.click()
}, 600)

window.setTimeout(() => {
  ;(document.querySelector('.motai-menu-trigger') as HTMLElement | null)?.click()
  window.setTimeout(() => pressText('button', '发布台'), 150)
}, 1500)

window.setTimeout(() => {
  const tab = params.get('tab') ?? 'queue'
  const label = tab === 'plan' ? '计划' : tab === 'ledger' ? '台账' : tab === 'settings' ? '设置' : '队列'
  pressText('.pub-tab', label)
}, 2400)

if (params.get('debug') === '1') {
  window.setTimeout(() => {
    const rect = (selector: string): unknown => {
      const node = document.querySelector<HTMLElement>(selector)
      if (!node) return null
      const box = node.getBoundingClientRect()
      return {
        top: Math.round(box.top),
        bottom: Math.round(box.bottom),
        height: Math.round(box.height),
        client: node.clientHeight,
        scroll: node.scrollHeight,
        overflow: getComputedStyle(node).overflowY,
      }
    }
    const pre = document.createElement('pre')
    pre.id = 'dbg'
    pre.textContent = JSON.stringify(
      {
        card: rect('.pub-card'),
        body: rect('.pub-body'),
        plan: rect('.pub-plan'),
        grid: rect('.pub-plan-grid'),
        panel: rect('.pub-plan .pub-panel'),
        note: rect('.pub-plan-note'),
        foot: rect('.pub-plan-foot'),
      },
      null,
      2,
    )
    document.body.appendChild(pre)
  }, 3200)
}
