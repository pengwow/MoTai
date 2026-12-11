/**
 * 「建一镜」面板：把写作面选中的一段变成制作工程里的一镜。
 *
 * 两个状态，一个面板：
 *  - `form` : 选工程、选场（或建新场）、认标题，然后加入；
 *  - `done` : 加好了，告诉作者落在哪个工程哪一镜，并留一条去制作面的路。
 *
 * 这里只做"建立"这一件事：不切面、不改正文、不顺手派生提示词。工程列表与条目
 * 都是点开面板时才拉的（懒），并且只拉一次——加完一镜之后它不会再拉一遍。
 */
import * as React from 'react'
import type { ProductionEntry, ProductionMeta, ProdItem } from '../../core/types'
import { api, messageOf } from '../api'
import { useTranslate, type ClientContext } from '../ctx'
import { readMemory, remember } from '../memo'
import {
  button,
  column,
  dialogCard,
  dialogOverlay,
  dialogTitle,
  hint,
  input,
  primary,
  row,
  select,
  spacer,
} from '../styles'
import { sourceLabel } from './prod-lib'

export interface MakeItemDialogProps {
  ctx: ClientContext
  bookId: string
  /** 出处：正文里的这一篇，以及选中的那段文字与段号。 */
  chapterId: string
  chapterTitle: string
  selection: { text: string; para?: number }
  onClose: () => void
  /** 一个工程都还没有：去制作面建一个。 */
  onGoMake: () => void
  onError: (message: string) => void
}

const card: React.CSSProperties = {
  ...dialogCard,
  width: 'min(420px, 100%)',
  gap: 10,
  padding: 18,
  // 面板自己收焦点（Enter/Escape），不要浏览器那圈蓝色描边。
  outline: 'none',
}

/** 选中的文字当标题：压成一行，取前 12 个字，去掉收尾标点。 */
function titleOf(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  const cut = line.length > 12 ? line.slice(0, 12) : line
  // 截断之后别把逗号顿号留在末尾，那是半个句子。
  return cut.replace(/[。！？…，、；：\s]+$/u, '')
}

/** 场在索引里的叫法：`sc-01 破庙`，没有名字就只有目录。 */
function sceneLabel(dir: string, titles: Record<string, string>): string {
  const leaf = dir.slice(dir.lastIndexOf('/') + 1)
  const named = titles[dir]
  return named === undefined ? leaf : `${leaf} ${named}`
}

/** 下一个空着的 `sc-NN`，和制作台的「＋ 新场」用同一条规则。 */
function nextScene(dirs: string[]): string {
  const used = new Set(dirs.filter((dir) => /^sc-\d+$/.test(dir)))
  let index = used.size + 1
  let dir = `sc-${String(index).padStart(2, '0')}`
  while (used.has(dir)) {
    index += 1
    dir = `sc-${String(index).padStart(2, '0')}`
  }
  return dir
}

export function MakeItemDialog({
  ctx,
  bookId,
  chapterId,
  chapterTitle,
  selection,
  onClose,
  onGoMake,
  onError,
}: MakeItemDialogProps): React.JSX.Element {
  const t = useTranslate(ctx)
  const memory = React.useMemo(() => readMemory(), [])

  const [productions, setProductions] = React.useState<ProductionEntry[] | null>(null)
  const [prodId, setProdId] = React.useState<string>('')
  const [items, setItems] = React.useState<ProdItem[] | null>(null)
  const [scene, setScene] = React.useState<string>('')
  const [title, setTitle] = React.useState(() => titleOf(selection.text))
  const [busy, setBusy] = React.useState(false)
  const [failure, setFailure] = React.useState<string | null>(null)
  const [made, setMade] = React.useState<{ item: ProdItem; meta: ProductionMeta } | null>(null)
  const ref = React.useRef<HTMLDivElement | null>(null)

  React.useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const list = await api.prodList(bookId)
        if (cancelled) return
        setProductions(list)
        const wanted = list.find((entry) => entry.id === memory.productionId) ?? list[0]
        setProdId(wanted === undefined ? '' : wanted.id)
      } catch (cause) {
        if (!cancelled) setFailure(messageOf(cause))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [bookId, memory.productionId])

  // 场从已有条目推：不额外要一份目录清单。
  React.useEffect(() => {
    if (prodId.length === 0) return
    let cancelled = false
    setItems(null)
    void (async () => {
      try {
        const list = await api.prodItems(bookId, prodId)
        if (cancelled) return
        setItems(list)
        const dirs = [...new Set(list.map((item) => item.path.split('/').slice(0, -1).join('/')))]
        const leaves = [...new Set(dirs.map((dir) => dir.slice(dir.lastIndexOf('/') + 1)))]
        const first = dirs[0]
        setScene(first ?? nextScene(leaves))
      } catch (cause) {
        if (!cancelled) setFailure(messageOf(cause))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [bookId, prodId])

  React.useEffect(() => {
    ref.current?.focus()
  }, [])

  const entry = productions?.find((row) => row.id === prodId) ?? null
  const meta = entry?.meta ?? null
  const titles = meta?.sceneTitles ?? {}
  const dirs = [...new Set((items ?? []).map((item) => item.path.split('/').slice(0, -1).join('/')))]
  const fresh = nextScene(dirs.map((dir) => dir.slice(dir.lastIndexOf('/') + 1)))
  const creating = scene.length === 0 || !dirs.includes(scene)

  const add = async (): Promise<void> => {
    if (meta === null || busy) return
    setBusy(true)
    setFailure(null)
    try {
      const item = await api.prodItemCreate({
        bookId,
        productionId: meta.id,
        parent: scene,
        title: title.trim().length > 0 ? title.trim() : t('prodUntitled'),
        from: {
          path: chapterId,
          text: selection.text,
          ...(selection.para === undefined ? {} : { para: selection.para }),
        },
      })
      // 记住这个工程：点「去制作面」时打开的正是它，而不是上次那个。
      remember({ productionId: meta.id })
      setMade({ item, meta })
    } catch (cause) {
      const message = messageOf(cause)
      setFailure(message)
      onError(message)
    } finally {
      setBusy(false)
    }
  }

  const field: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 }

  return (
    <div
      style={dialogOverlay}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={ref}
        style={card}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={t(made === null ? 'prodLinkItem' : 'prodLinkDone')}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose()
          if (event.key === 'Enter' && made === null && !event.nativeEvent.isComposing) void add()
        }}
      >
        <h2 style={dialogTitle}>{t(made === null ? 'prodLinkItem' : 'prodLinkDone')}</h2>

        <div style={hint}>
          {t('prodLinkFrom')
            .replace('{doc}', chapterTitle.length > 0 ? chapterTitle : sourceLabel(chapterId))
            .replace('{n}', String(selection.para ?? 1))}
        </div>
        <div
          style={{
            ...hint,
            padding: '6px 8px',
            borderLeft: '2px solid var(--mt-line-3)',
            color: 'var(--mt-text-2)',
            maxHeight: 54,
            overflow: 'hidden',
          }}
        >
          {selection.text.replace(/\s+/g, ' ').trim().slice(0, 60)}
        </div>

        {made !== null ? (
          <>
            <div style={{ ...hint, color: 'var(--mt-text)' }}>
              {t('prodLinkLinked')
                .replace('{prod}', made.meta.title)
                .replace('{no}', made.item.title)}
            </div>
            <div style={{ ...row, justifyContent: 'flex-end' }}>
              <button style={button} onClick={onClose}>
                {t('prodClose')}
              </button>
              <button style={primary} onClick={onGoMake}>
                {t('prodLinkGoMake')} →
              </button>
            </div>
          </>
        ) : productions === null ? (
          <div style={hint}>{t('prodLoading')}</div>
        ) : productions.length === 0 ? (
          <>
            <div style={hint}>{t('prodNoProduction')}</div>
            <div style={{ ...row, justifyContent: 'flex-end' }}>
              <button style={button} onClick={onClose}>
                {t('cancel')}
              </button>
              <button style={primary} onClick={onGoMake}>
                {t('prodLinkCreateProd')}
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={field}>
              <span style={{ ...hint, width: 34 }}>{t('prodLinkProd')}</span>
              <select
                style={{ ...select, flex: 1 }}
                value={prodId}
                onChange={(event) => setProdId(event.target.value)}
              >
                {(productions ?? []).map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.meta?.title ?? row.warning ?? row.id}
                  </option>
                ))}
              </select>
            </div>
            <div style={field}>
              <span style={{ ...hint, width: 34 }}>{t('prodLinkScene')}</span>
              <select
                style={{ ...select, flex: 1 }}
                value={creating ? fresh : scene}
                onChange={(event) => setScene(event.target.value)}
                disabled={items === null}
              >
                {dirs.map((dir) => (
                  <option key={dir} value={dir}>
                    {sceneLabel(dir, titles)}
                  </option>
                ))}
                <option value={fresh}>{t('prodLinkNewScene').replace('{dir}', fresh)}</option>
              </select>
            </div>
            <div style={field}>
              <span style={{ ...hint, width: 34 }}>{t('prodLinkItemTitle')}</span>
              <input
                style={{ ...input, flex: 1 }}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                aria-label={t('prodLinkItemTitle')}
              />
            </div>
            {failure === null ? null : (
              <div style={{ ...column, ...hint, color: 'var(--mt-error)' }}>{failure}</div>
            )}
            <div style={{ ...row, justifyContent: 'flex-end' }}>
              <button style={button} onClick={onClose} disabled={busy}>
                {t('cancel')}
              </button>
              <span style={spacer} />
              <button style={primary} onClick={() => void add()} disabled={busy || meta === null}>
                {busy ? '…' : t('prodLinkCreate')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
