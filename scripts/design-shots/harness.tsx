/**
 * Render harness: mounts the real `MotaiPanel` in a browser so the design can be
 * screenshotted from the actual components, not from a mock-up.
 *
 * Query params:
 *   view=project  open the first book (clicks the real card, so the real
 *                 `openBook` path runs)
 *   dark=1        set the host's `data-ds-dark-theme` attribute before mount
 */
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { MotaiPanel } from '../../src/client/panel'
import { zh } from '../../src/client/i18n'
import type { ClientContext } from '../../src/client/ctx'

const query = (window as unknown as { __HARNESS_QUERY__?: string }).__HARNESS_QUERY__ ?? ''
// The panel restores its last screen from localStorage; each shot must start clean
// or a previous run's click (e.g. into Settings) decides what this one renders.
try {
  localStorage.removeItem('motai.memory.v1')
} catch {
  // A harness page does not need storage at all.
}

const params = new URLSearchParams(query)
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
  if (params.get('view') === 'settings') {
    window.setTimeout(() => {
      const settings = Array.from(document.querySelectorAll('button')).find((node) =>
        node.textContent?.includes('设置'),
      )
      ;(settings as HTMLElement | undefined)?.click()
    }, 500)
  }

  // Deep-link check: the hero button must land on that chapter, not chapter one.
  if (params.get('view') === 'shelf' && params.get('continue') === '1') {
    window.setTimeout(() => {
      const cta = Array.from(document.querySelectorAll('button')).find((node) =>
        node.textContent?.includes('打开这一章'),
      )
      ;(cta as HTMLElement | undefined)?.click()
    }, 600)
  }

  // Book editor: opened either from the header button or the card's ⋯ menu.
  if (params.get('view') === 'shelf' && params.get('dialog')) {
    window.setTimeout(() => {
      if (params.get('dialog') === 'new') {
        const create = Array.from(document.querySelectorAll('button')).find((node) =>
          node.textContent?.includes('新建书'),
        )
        ;(create as HTMLElement | undefined)?.click()
      } else {
        const more = document.querySelector('.motai-more') as HTMLElement | null
        more?.click()
        window.setTimeout(() => {
          const edit = Array.from(document.querySelectorAll('.motai-menu button')).find((node) =>
            node.textContent?.trim() === '编辑',
          )
          ;(edit as HTMLElement | undefined)?.click()
        }, 300)
      }
    }, 600)
  }

  if (params.get('view') === 'shelf' && params.get('menu') === '1') {
    window.setTimeout(() => {
      const more = document.querySelector('.motai-more') as HTMLElement | null
      more?.click()
    }, 600)
  }

  // Proves the dismiss hook: open the menu, then click the page body. If the menu
  // is still in the DOM the screenshot shows it — that is the assertion.
  if (params.get('dismiss') === '1') {
    window.setTimeout(() => {
      const target = document.querySelector('.motai-page') as HTMLElement | null
      target?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    }, 1200)
  }

  if (params.get('view') === 'project') {
    // Each step waits for React to commit the previous one: clicking a card
    // unmounts the shelf, so a same-tick query would look at stale DOM.
    const after = (ms: number, run: () => void): void => {
      window.setTimeout(run, ms)
    }

    after(500, () => {
      const card = document.querySelector('.motai-book') as HTMLElement | null
      card?.click()
    })

    after(1000, () => {
      if (params.get('rail') === '1') {
        const railButton = Array.from(document.querySelectorAll('aside button')).find(
          (node) => node.textContent?.trim() === '资料',
        )
        ;(railButton as HTMLElement | undefined)?.click()
      }
      if (params.get('export') === '1') {
        const exportButton = Array.from(document.querySelectorAll('button')).find((node) =>
          node.textContent?.includes('导出'),
        )
        ;(exportButton as HTMLElement | undefined)?.click()
      }
      if (params.get('preview') === '1') {
        const toggle = Array.from(document.querySelectorAll('button')).find(
          (node) => node.textContent?.trim() === '预览',
        )
        ;(toggle as HTMLElement | undefined)?.click()
      }
    })
  }

}
