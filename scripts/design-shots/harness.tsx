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
  if (params.get('view') === 'project') {
    window.setTimeout(() => {
      const card = document.querySelector('.motai-book') as HTMLElement | null
      card?.click()
      if (params.get('preview') === '1') {
        window.setTimeout(() => {
          const buttons = Array.from(document.querySelectorAll('.motai-bar button, button'))
          const toggle = buttons.find((node) => node.textContent?.trim() === '预览')
          ;(toggle as HTMLElement | undefined)?.click()
        }, 500)
      }
    }, 500)
  }
}
