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
  localStorage.removeItem('motai.appearance.v1')
} catch {
  // A harness page does not need storage at all.
}

const params = new URLSearchParams(query)
if (params.get('dark') === '1') document.body.setAttribute('data-ds-dark-theme', '')

// `tree=380&railWidth=420`: shot the pane proportions the writer dragged out, instead
// of the defaults the fresh-page reset always produces.
const seeded = {
  ...(params.get('tree') ? { treeWidth: Number(params.get('tree')) } : {}),
  ...(params.get('railWidth') ? { railWidth: Number(params.get('railWidth')) } : {}),
  ...(params.get('treeCollapsed') === '1' ? { treeCollapsed: true } : {}),
}
if (Object.keys(seeded).length > 0) {
  try {
    localStorage.setItem('motai.memory.v1', JSON.stringify({ screen: 'shelf', ...seeded }))
  } catch {
    // A harness page does not need storage at all.
  }
}

// `ui=xlarge&rfont=kai&rsize=22`: shot the 通用 type controls at a chosen setting.
const appearance = {
  ...(params.get('ui') ? { uiSize: params.get('ui') } : {}),
  ...(params.get('uifont') ? { uiFont: params.get('uifont') } : {}),
  ...(params.get('rfont') ? { readingFont: params.get('rfont') } : {}),
  ...(params.get('rsize') ? { readingSize: Number(params.get('rsize')) } : {}),
  ...(params.get('lh') ? { readingLineHeight: params.get('lh') } : {}),
  ...(params.get('measure') ? { readingMeasure: params.get('measure') } : {}),
}
if (Object.keys(appearance).length > 0) {
  try {
    localStorage.setItem('motai.appearance.v1', JSON.stringify(appearance))
  } catch {
    // A harness page does not need storage at all.
  }
}

/**
 * `treeSkin=book|cards|compact`: three looks for the chapter tree, as CSS over the
 * real component (inline styles need `!important`). Harness-only on purpose — the
 * demos are for choosing a direction, nothing here ships in the plugin.
 */
const TREE_SKINS: Record<string, string> = {
  // 书卷式：卷头像分节标题，章行挂在一条导引线上，标题用宋体。
  book: `
.motai-pane-tree { background: var(--mt-tree-bg) !important; }
.motai-pane-tree .motai-volume-head {
  margin: 14px 4px 4px !important; padding: 0 0 5px !important;
  border-bottom: 1px solid var(--mt-line) !important;
  letter-spacing: 0.16em !important; font-size: 10.5px !important;
  font-weight: 600 !important; color: var(--mt-text-3) !important; gap: 6px !important;
}
.motai-pane-tree .motai-volume:first-of-type .motai-volume-head { margin-top: 2px !important; }
.motai-pane-tree .motai-volume-title { flex: 1 1 auto !important; }
.motai-pane-tree .motai-chapters { position: relative !important; margin: 3px 0 0 !important; padding: 0 2px 0 16px !important; }
.motai-pane-tree .motai-chapters::before {
  content: ''; position: absolute; left: 7px; top: 6px; bottom: 6px;
  width: 1px; background: var(--mt-line-2);
}
.motai-pane-tree .motai-row { position: relative !important; }
.motai-pane-tree .motai-row::before {
  content: ''; position: absolute; left: 5px; top: calc(50% - 1.5px);
  width: 4px; height: 4px; border-radius: 50%; background: var(--mt-line-3);
}
.motai-pane-tree .motai-row[data-active="1"]::before { background: var(--mt-accent) !important; }
.motai-pane-tree .motai-row > button:first-child { padding: 0 7px 0 9px !important; border-radius: 4px !important; }
.motai-pane-tree .motai-row > button:first-child:hover { background: var(--mt-surface-2) !important; }
.motai-pane-tree .motai-row[data-active="1"] > button:first-child {
  background: color-mix(in srgb, var(--mt-accent) 7%, transparent) !important;
}
.motai-pane-tree .motai-chapter-active { display: none !important; }
.motai-pane-tree .motai-chapter-done { display: none !important; }
.motai-pane-tree .motai-row[data-status="done"]::before { background: var(--mt-ok) !important; }
.motai-pane-tree .motai-row[data-active="1"]::before { background: var(--mt-accent) !important; }
.motai-pane-tree .motai-chapter-title {
  font-family: var(--mt-serif) !important; font-size: 13px !important;
}
.motai-pane-tree .motai-row[data-active="1"] .motai-chapter-title {
  color: var(--mt-accent) !important; font-weight: 600 !important;
}
.motai-pane-tree .motai-chapter-words { opacity: 0 !important; transition: opacity 0.12s ease; }
.motai-pane-tree .motai-row:hover .motai-chapter-words,
.motai-pane-tree .motai-row[data-active="1"] .motai-chapter-words { opacity: 0.75 !important; }
`,
  // 卡片式：每卷一张浅底卡，章行圆角悬浮，当前章整行高亮。
  cards: `
.motai-pane-tree { background: var(--mt-bg) !important; padding: 8px !important; }
.motai-pane-tree .motai-volume {
  background: var(--mt-surface) !important; border: 1px solid var(--mt-line) !important;
  border-radius: 10px !important; padding: 4px 5px 7px !important; margin: 0 0 9px !important;
}
.motai-pane-tree .motai-volume-head {
  margin: 0 !important; padding: 5px 7px 6px !important; border-bottom: 1px dotted var(--mt-line) !important;
  font-size: 12px !important; font-weight: 600 !important; color: var(--mt-text-2) !important; letter-spacing: 0.02em !important;
}
.motai-pane-tree .motai-volume-count {
  border: 1px solid var(--mt-line-2) !important; border-radius: 999px !important; padding: 0 6px !important;
}
.motai-pane-tree .motai-chapters { padding: 5px 2px 0 !important; gap: 2px !important; }
.motai-pane-tree .motai-row > button:first-child { height: 30px !important; border-radius: 7px !important; }
.motai-pane-tree .motai-row > button:first-child:hover { background: var(--mt-surface-2) !important; }
.motai-pane-tree .motai-row[data-active="1"] > button:first-child {
  background: color-mix(in srgb, var(--mt-accent) 11%, transparent) !important;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mt-accent) 26%, transparent) !important;
}
.motai-pane-tree .motai-chapter-active { display: none !important; }
.motai-pane-tree .motai-chapter-title { font-size: 12px !important; }
.motai-pane-tree .motai-row[data-active="1"] .motai-chapter-title { color: var(--mt-accent) !important; font-weight: 600 !important; }
`,
  // 紧凑式：行高 22，字数只在悬浮时出现，卷头是一行小字。
  compact: `
.motai-pane-tree .motai-volume-head {
  margin: 9px 2px 2px !important; padding: 0 !important; border: none !important;
  letter-spacing: 0.08em !important; font-size: 10px !important; font-weight: 600 !important;
}
.motai-pane-tree .motai-volume-title { flex: 1 1 auto !important; }
.motai-pane-tree .motai-volume-head > button:first-of-type {
  width: 14px !important; height: 14px !important; padding: 0 !important;
  border: none !important; background: transparent !important; font-size: 10px !important;
}
.motai-pane-tree .motai-chapters { padding: 0 !important; gap: 0 !important; }
.motai-pane-tree .motai-row > button:first-child {
  height: 22px !important; padding: 0 6px 0 22px !important; border-radius: 4px !important; gap: 6px !important;
}
.motai-pane-tree .motai-row > button:first-child:hover { background: var(--mt-surface-2) !important; }
.motai-pane-tree .motai-row[data-active="1"] > button:first-child { background: var(--mt-surface-2) !important; }
.motai-pane-tree .motai-chapter-active { width: 2px !important; top: 4px !important; bottom: 4px !important; }
.motai-pane-tree .motai-chapter-title { font-size: 11.5px !important; }
.motai-pane-tree .motai-chapter-words { display: none !important; }
`,
}

const skin = params.get('treeSkin')
if (skin !== null && TREE_SKINS[skin] !== undefined) {
  const style = document.createElement('style')
  style.setAttribute('data-motai-tree-skin', skin)
  style.textContent = TREE_SKINS[skin] ?? ''
  document.head.appendChild(style)
}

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

  // Settings → 书骨架: the library skeleton page, optionally with one document open
  // (`skdoc=1`) and its source (`edit=1`).
  if (params.get('view') === 'skeleton') {
    const click = (label: string): void => {
      const button = Array.from(document.querySelectorAll('button')).find((node) =>
        node.textContent?.includes(label),
      )
      ;(button as HTMLElement | undefined)?.click()
    }
    window.setTimeout(() => {
      click('设置')
      window.setTimeout(() => {
        click('维护书骨架')
        if (params.get('skdoc') === '1') {
          window.setTimeout(() => {
            const row = document.querySelector('.motai-sk-row button')
            ;(row as HTMLElement | undefined)?.click()
            if (params.get('edit') === '1') {
              window.setTimeout(() => {
                const edit = Array.from(document.querySelectorAll('button')).find(
                  (node) => node.textContent?.trim() === '编辑',
                )
                ;(edit as HTMLElement | undefined)?.click()
              }, 400)
            }
          }, 600)
        }
      }, 600)
    }, 600)
  }

  // The new-layer dialog on the skeleton page.
  if (params.get('view') === 'skeleton' && params.get('layerDialog') === '1') {
    window.setTimeout(() => {
      const open = Array.from(document.querySelectorAll('button')).find((node) =>
        node.textContent?.includes('新建层'),
      )
      ;(open as HTMLElement | undefined)?.click()
    }, 1400)
  }

  // The book's navigation page: `⋯ →「工程导航…」`, the dialog that holds README.md.
  if (params.get('readme') === '1') {
    window.setTimeout(() => {
      const trigger = document.querySelector('.motai-menu-trigger')
      ;(trigger as HTMLElement | undefined)?.click()
      window.setTimeout(() => {
        const item = Array.from(document.querySelectorAll('.motai-menu button')).find((node) =>
          (node.textContent ?? '').includes('工程导航'),
        )
        ;(item as HTMLElement | undefined)?.click()
      }, 400)
    }, 900)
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

  // Layered rail: open the panel, then the strip button for that layer. The strip
  // labels are the real i18n strings, so this clicks exactly what a user clicks.
  if (params.get('rail')) {
    const rail = params.get('rail') ?? ''
    window.setTimeout(() => {
      const key = `rail_${rail}`
      const translated = translate(key)
      // A custom layer has no i18n key: its tab is labelled by its `_layer.json`.
      const label = translated === key ? (params.get('railLabel') ?? rail) : translated
      const open = Array.from(document.querySelectorAll('button')).find(
        (node) => node.textContent?.trim() === label,
      )
      ;(open as HTMLElement | undefined)?.click()
      // `doc=1`: also open the first document. `doc=cast` / `doc=plot` pick one,
      // so the reading view can be shot with a narrow and with a wide table.
      if (params.get('doc')) {
        const which = params.get('doc')
        const pattern =
          which === 'plot'
            ? /情节线状态机/
            : which === 'cast'
              ? /人物索引/
              : which === 'style'
                ? /文风纪律/
                : /世界观规则|人物索引/
        window.setTimeout(() => {
          const row = Array.from(document.querySelectorAll('.motai-rail button')).find((node) =>
            pattern.test(node.textContent ?? ''),
          )
          ;(row as HTMLElement | undefined)?.click()
          // `edit=1`: the document's other mode, the dimmed Markdown source.
          if (params.get('edit') === '1') {
            window.setTimeout(() => {
              const edit = Array.from(document.querySelectorAll('.motai-rail button')).find(
                (node) => node.textContent?.trim() === '编辑',
              )
              ;(edit as HTMLElement | undefined)?.click()
            }, 400)
          }
        }, 500)
      }
    }, 900)
  }

  // `analysis=1`: open a layer's rail, hit 「识别」, then 「开始识别」 — the running
  // pane, whose numbers must come from live events rather than a card count.
  if (params.get('analysis') === '1') {
    window.setTimeout(() => {
      const identify = Array.from(document.querySelectorAll('button')).find(
        (node) => node.textContent?.trim() === '识别',
      )
      ;(identify as HTMLElement | undefined)?.click()
      window.setTimeout(() => {
        const start = Array.from(document.querySelectorAll('button')).find(
          (node) => node.textContent?.trim() === '开始识别',
        )
        ;(start as HTMLElement | undefined)?.click()
      }, 500)
    }, 1700)
  }

  // `hover=1`: the citation's card is drawn on demand, so the shot has to hover it.
  if (params.get('hover') === '1') {
    window.setTimeout(() => {
      const cite = document.querySelector('.motai-doc .motai-ch-ref') as HTMLElement | null
      cite?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    }, 2600)
  }

  // `iconTip=1`: same idea for the chapter bar's icon buttons — their label is drawn
  // on hover, so a shot of it has to hover.
  if (params.get('iconTip') === '1') {
    window.setTimeout(() => {
      const target = Array.from(document.querySelectorAll('button')).find(
        (node) => node.getAttribute('aria-label') === '预览',
      ) as HTMLElement | undefined
      target?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    }, 2600)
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

  // AI cover: open the editor on the first book, then press the AI button. The
  // stub decides whether a draft ever shows up (`ai=done`).
  if (params.get('view') === 'shelf' && params.get('dialog') === 'edit' && params.get('ai')) {
    window.setTimeout(() => {
      const press = Array.from(document.querySelectorAll('button')).find((node) =>
        node.textContent?.trim() === '让 AI 画封面',
      )
      ;(press as HTMLElement | undefined)?.click()
    }, 1500)
  }

  // Proves the dismiss hook: open the menu, then click the page body. If the menu
  // is still in the DOM the screenshot shows it — that is the assertion.
  if (params.get('dismiss') === '1') {
    window.setTimeout(() => {
      const target = document.querySelector('.motai-page') as HTMLElement | null
      target?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    }, 1200)
  }

  // Selection check: what selected text looks like in each palette.
  //
  // Driven through the keyboard on purpose. CodeMirror redraws its own selection
  // layer from its internal state, so a `window.getSelection()` range would paint
  // only the browser's native highlight — i.e. exactly the state a writer never
  // sees, and the one that hid this bug. Arrow keys update the real state, so the
  // screenshot shows the same two layers the app composites.
  if (params.get('select') === '1') {
    window.setTimeout(() => {
      const content = document.querySelector('.cm-content') as HTMLElement | null
      const lines = document.querySelectorAll('.cm-line')
      const target = lines[2] as HTMLElement | undefined
      if (!content || !target) return
      content.focus()
      const press = (key: string, shift = false): void => {
        content.dispatchEvent(
          new KeyboardEvent('keydown', { key, shiftKey: shift, bubbles: true, cancelable: true }),
        )
      }
      // Put the caret at the start of that paragraph, then select 16 characters.
      // Two ArrowDowns drop past the `# 标题` line and the blank line: selecting from
      // the very top would quote the heading together with half a sentence.
      press('ArrowDown')
      press('ArrowDown')
      press('Home')
      for (let index = 0; index < 16; index += 1) press('ArrowRight', true)
    }, 1400)
  }

  // `draft=1`: 定稿章（fixture 的默认）改回草稿，这样输入栏上的按钮是「续写」而不是
  // 「写下一章」——大部分版面图想拍的是日常状态，不是刚交稿的那一章。
  if (params.get('view') === 'project' && params.get('draft') === '1') {
    window.setTimeout(() => {
      const back = Array.from(document.querySelectorAll('button')).find((node) =>
        (node.textContent ?? '').trim() === '改回草稿')
      ;(back as HTMLElement | undefined)?.click()
    }, 1150)
  }

  // `search=1`: ⌘⇧F 打开书内搜索并输入一个词；`jump=1` 再回车跳到第二处。
  if (params.get('view') === 'project' && params.get('search') === '1') {
    window.setTimeout(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'f', metaKey: true, shiftKey: true, bubbles: true, cancelable: true }),
      )
    }, 1300)
    window.setTimeout(() => {
      const field = document.querySelector('.motai-search-query') as HTMLInputElement | null
      if (field === null) return
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(field, '铜板')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }, 1550)
    if (params.get('scope') === 'docs') {
      window.setTimeout(() => {
        const tab = Array.from(document.querySelectorAll('.motai-search-tab')).find(
          (node) => (node.textContent ?? '').trim() === '资料',
        ) as HTMLElement | undefined
        tab?.click()
      }, 1900)
    }
    if (params.get('jump') === '1') {
      window.setTimeout(() => {
        const field = document.querySelector('.motai-search-query') as HTMLInputElement | null
        const second = document.querySelectorAll('.motai-search-hit')[1] as HTMLElement | undefined
        if (second !== undefined) second.click()
        else field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      }, 2100)
    }
  }

  // `queue=1`: 点两条动作（配合 stub 的 `hold=1`，第一条的回答不放行），
  // 让输入栏上出现「在跑 / 等待中」的队列条——排队这件事要能被拍下来。
  if (params.get('view') === 'project' && params.get('queue') === '1') {
    const press = (label: string): void => {
      const button = Array.from(document.querySelectorAll('.motai-composer button')).find(
        (node) => (node.textContent ?? '').trim() === label,
      ) as HTMLElement | undefined
      button?.click()
    }
    window.setTimeout(() => press('审稿'), 1250)
    window.setTimeout(() => press('拟细纲'), 1450)
  }

  // `compose=…`: 往输入栏里打字。发送按钮随之从灰变亮，这就是那张要拍的图。
  if (params.get('view') === 'project' && params.get('compose')) {
    window.setTimeout(() => {
      const input = document.querySelector('.motai-composer input') as HTMLInputElement | null
      if (input === null) return
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, params.get('compose'))
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }, 2050)
  }

  // 选区浮条的两步之后：点「编辑」看到就地指令框，点「引用」看到输入栏里的引用条。
  // 时机都压在 select 之后（1400ms 划好词），免得点到还没出现的按钮。
  if (params.get('select') === '1' && (params.get('edit') === '1' || params.get('quote') === '1')) {
    window.setTimeout(() => {
      const label = params.get('edit') === '1' ? '编辑' : '引用'
      const button = Array.from(document.querySelectorAll('.motai-sel-tools button')).find((node) =>
        (node.textContent ?? '').includes(label),
      ) as HTMLButtonElement | undefined
      button?.click()
    }, 1800)
    if (params.get('edit') === '1') {
      window.setTimeout(() => {
        const input = document.querySelector('.motai-sel-tools.edit input') as HTMLInputElement | null
        if (input === null) return
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        setter?.call(input, '让这里的冷更实一点，别点破')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }, 2200)
    }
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
        // 导出是书名那行的 ⋯（只有 aria-label），不是一段可见文字。
        const exportButton = Array.from(document.querySelectorAll('button')).find(
          (node) => node.getAttribute('aria-label') === '导出' || node.textContent?.includes('导出'),
        )
        ;(exportButton as HTMLElement | undefined)?.click()
      }
      if (params.get('foldVolume') === '1') {
        const fold = Array.from(document.querySelectorAll('button')).find(
          (node) => node.getAttribute('aria-label') === '收起本卷',
        )
        ;(fold as HTMLElement | undefined)?.click()
      }
      if (params.get('preview') === '1') {
        // 预览是个图标按钮（只有 aria-label），按名字找。
        const toggle = Array.from(document.querySelectorAll('button')).find(
          (node) => node.getAttribute('aria-label') === '预览',
        )
        ;(toggle as HTMLElement | undefined)?.click()
      }
    })
  }

}
