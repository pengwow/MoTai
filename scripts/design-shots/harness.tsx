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
  ...(params.get('shelf') ? { shelfScale: Number(params.get('shelf')) } : {}),
}
if (Object.keys(appearance).length > 0) {
  try {
    localStorage.setItem('motai.appearance.v1', JSON.stringify(appearance))
  } catch {
    // A harness page does not need storage at all.
  }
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

  // The 「说明：它怎么进写作会话」 card on the skeleton page.
  if (params.get('view') === 'skeleton' && params.get('help') === '1') {
    window.setTimeout(() => {
      const open = document.querySelector<HTMLElement>('.motai-sk-help-open')
      open?.click()
    }, 1400)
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
          which === 'castcard'
            ? /陆沉/
            : which === 'plot'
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

  // `chapterMenu=1`: open a chapter row's ⋯ menu, to see where it lands.
  if (params.get('chapterMenu') === '1') {
    window.setTimeout(() => {
      const more = document.querySelector('.motai-row .motai-row-more') as HTMLElement | null
      more?.click()
    }, 2500)
  }

  // `unlock=1`: a settled chapter is read-only; press 「继续编辑」 to see the confirm.
  if (params.get('unlock') === '1') {
    window.setTimeout(() => {
      const reopen = Array.from(document.querySelectorAll('button')).find(
        (node) => (node.textContent ?? '').trim() === '继续编辑',
      ) as HTMLButtonElement | undefined
      reopen?.click()
    }, 2600)
  }

  // `chapterQuote=1`: same menu, then 「引用到会话」 — the chapter lands in the
  // composer's quote row and nothing is sent.
  if (params.get('chapterQuote') === '1') {
    window.setTimeout(() => {
      const more = document.querySelector('.motai-row .motai-row-more') as HTMLElement | null
      more?.click()
      window.setTimeout(() => {
        const item = Array.from(document.querySelectorAll('.motai-menu button')).find((node) =>
          (node.textContent ?? '').includes('引用到会话'),
        ) as HTMLButtonElement | undefined
        item?.click()
      }, 200)
    }, 2500)
  }

  // `focus=<aria-label>`: put keyboard focus on one control (focus-ring shots).
  if (params.get('focus')) {
    window.setTimeout(() => {
      const target = Array.from(document.querySelectorAll<HTMLElement>('button')).find(
        (node) => node.getAttribute('aria-label') === params.get('focus'),
      )
      target?.focus()
    }, 700)
  }

  // `source=1`: the source view — monospace + line numbers on the left, whole-chapter
  // preview on the right, and the button itself in its pressed state.
  if (params.get('source') === '1') {
    window.setTimeout(() => {
      const source = Array.from(document.querySelectorAll('button')).find(
        (node) => node.getAttribute('aria-label') === '源码',
      ) as HTMLElement | undefined
      source?.click()
    }, 2500)
  }

  // `makeHint=1`: the disabled 「制作」 tab's card — the one thing that tab still does.
  if (params.get('makeHint') === '1') {
    window.setTimeout(() => {
      const tab = document.querySelector('[data-mode="make"]') as HTMLElement | null
      tab?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
    }, 900)
  }

  // `editorMenu=1`: the chapter bar's ⚙ 编辑器设置 popover — its density is the point.
  if (params.get('editorMenu') === '1') {
    window.setTimeout(() => {
      const gear = Array.from(document.querySelectorAll('button')).find(
        (node) => node.getAttribute('aria-label') === '编辑器设置',
      ) as HTMLElement | undefined
      gear?.click()
    }, 2600)
  }

  // `iconTip=1`: same idea for the chapter bar's icon buttons — their label is drawn
  // on hover, so a shot of it has to hover.
  if (params.get('iconTip') !== null) {
    window.setTimeout(() => {
      // `iconTip=source` checks the longest hint there is: it has to wrap, not overflow.
      const want = params.get('iconTip') === 'source' ? '源码' : '预览'
      const target = Array.from(document.querySelectorAll('button')).find(
        (node) => node.getAttribute('aria-label') === want,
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
  // stub decides whether a model is configured (`image=`) and whether the answer
  // ever arrives (`aiphase=waiting`).
  if (params.get('view') === 'shelf' && params.get('dialog') === 'edit' && params.get('ai')) {
    window.setTimeout(() => {
      const press = Array.from(document.querySelectorAll('button')).find((node) =>
        node.textContent?.trim() === 'AI 生成封面',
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
