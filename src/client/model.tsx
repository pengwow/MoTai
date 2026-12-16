/**
 * The two model pickers, and the one rule that ties them together.
 *
 * A writer runs several books at once, so a single global "the model" is the
 * wrong shape: switching one book to the reasoning model for a hard chapter must
 * not silently move every other book. The split is therefore:
 *
 * - **settings page** (`ModelField`) — the default a *new* book starts with. Saved
 *   with the rest of the settings form, mirrored to the Host default so the
 *   Host's own surfaces agree.
 * - **composer** (`ModelCapsule`) — the model *this* book writes with. It writes
 *   `book.json` only; the settings default is left alone (v0.3 §12.7).
 *
 * Both draw the same menu, because the difference between them is scope, not
 * shape. Nothing here merges state: the Host returns `default` / `book` /
 * `effective` already resolved.
 */
import * as React from 'react'
import { createPortal } from 'react-dom'
import type { ModelCatalogView, MotaiModelChoice, MotaiModelSelection } from '../core/types'
import { api, messageOf } from './api'
import type { Translate } from './ctx'
import { useDismissOnOutside } from './dismiss'
import { useHoverTip } from './hover-tip'
import { MT_ROOT_CLASS } from './theme'
import { button, hint, menuItem, metaText, row, select, spacer, uiFont, uiFontCss } from './styles'

const MODEL_CSS = `
.motai-model-menu { min-width: 292px; max-width: 340px; max-height: 330px; overflow-y: auto; }
.motai-model-group { font-size: ${uiFontCss(10.5)}; letter-spacing: .14em; color: var(--mt-text-3); padding: 6px 8px 2px; }
.motai-model-check { width: 12px; flex: 0 0 auto; color: var(--mt-accent); }
.motai-model-efforts { display: flex; gap: 4px; padding: 0 8px 6px 26px; flex-wrap: wrap; }
.motai-model-efforts > button {
  height: 21px; padding: 0 7px; font-size: ${uiFontCss(11)}; border-radius: 5px;
  border: 1px solid var(--mt-line-2); background: transparent; color: var(--mt-text-3);
  font: inherit; font-size: ${uiFontCss(11)}; cursor: pointer;
}
.motai-model-efforts > button[data-on='1'] { color: var(--mt-accent); border-color: var(--mt-accent-line); }
.motai-model-foot { border-top: 1px solid var(--mt-line); margin-top: 4px; padding: 6px 8px 2px; }
.motai-model-capsule {
  max-width: 196px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.motai-model-capsule[data-custom='1'] { color: var(--mt-accent); border-color: var(--mt-accent-line); }
`

/** The pill in the composer: 25px tall, quiet until the book disagrees with the default. */
const capsule: React.CSSProperties = {
  ...button,
  height: 25,
  padding: '0 9px',
  gap: 5,
  display: 'inline-flex',
  alignItems: 'center',
  fontSize: uiFont(11.5),
  flex: '0 0 auto',
}
const capsuleOn: React.CSSProperties = { ...capsule, color: 'var(--mt-accent)', border: '1px solid var(--mt-accent-line)' }
/** The settings field: same box as every other `select` in that form. */
const field: React.CSSProperties = {
  ...select,
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  textAlign: 'left',
}
const anchor: React.CSSProperties = { position: 'relative', minWidth: 0 }
const itemText: React.CSSProperties = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const noteText: React.CSSProperties = {
  fontSize: uiFont(11.5),
  color: 'var(--mt-text-3)',

  lineHeight: 1.6,
}

interface ModelPopoverProps {
  open: boolean
  /** The trigger: placement is measured from it on open, scroll and resize. */
  trigger: React.RefObject<HTMLElement | null>
  /** `up` for the composer (it sits at the bottom of the pane), `down` for a form field. */
  side: 'up' | 'down'
  children: React.ReactNode
}

/**
 * The menu, portalled to `<body>`.
 *
 * The composer is `overflow: auto` (its answer panel can grow), and an absolutely
 * positioned popover inside it was clipped to the composer box — the menu was in
 * the DOM and invisible on screen. A portal plus measured `position: fixed`
 * escapes any such ancestor; the alternative (restructuring the pane so nothing
 * clips) would couple the composer's layout to where a menu happens to open.
 */
function ModelPopover({ open, trigger, side, children }: ModelPopoverProps) {
  const [spot, setSpot] = React.useState<{ top: number; right: number } | null>(null)

  React.useLayoutEffect(() => {
    if (!open) {
      setSpot(null)
      return
    }
    const measure = (): void => {
      const rect = trigger.current?.getBoundingClientRect()
      if (!rect) return
      setSpot({
        top: side === 'up' ? rect.top - 8 : rect.bottom + 6,
        right: Math.max(8, window.innerWidth - rect.right),
      })
    }
    measure()
    // One frame later too: opening the menu can settle a layout in the same tick
    // (the composer grows a row of height when its own notice appears), and a
    // popover anchored to the stale rect sits a few dozen pixels off.
    const frame = window.requestAnimationFrame(measure)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [open, side, trigger])

  if (!open || !spot || typeof document === 'undefined') return null
  return createPortal(
    <div
      style={{
        position: 'fixed',
        top: spot.top,
        right: spot.right,
        left: 'auto',
        bottom: 'auto',
        zIndex: 60,
        transform: side === 'up' ? 'translateY(-100%)' : undefined,
      }}
      // `.motai-root` travels with the portal: the menu's colours and shadows are
      // `--mt-*` tokens defined on that class, and `<body>` is outside it. The menu
      // itself stays inside — nesting two `.motai-menu` would make the outer one an
      // empty absolute-positioned box (which is exactly how it first looked).
      className={`${MT_ROOT_CLASS} motai-menu motai-model-menu`}
    >
      {children}
    </div>,
    document.body,
  )
}

/** Display name of a selection, falling back to the raw id when the catalog lost it. */
export function modelName(catalog: ModelCatalogView | null, selection: MotaiModelSelection | null): string {
  if (!selection) return ''
  for (const group of catalog?.groups ?? []) {
    for (const model of group.models) {
      if (model.id === selection.model) return model.name
    }
  }
  return selection.model
}

export interface ModelMenuProps {
  catalog: ModelCatalogView
  /** What is selected now: the book's pin, or the settings default. */
  value: MotaiModelSelection | null
  /** Offer「跟随默认」as the first row (composer only). */
  allowDefault?: boolean
  t: Translate
  onPick: (selection: MotaiModelSelection | null) => void
  onOpenSettings?: () => void
}

/** The popover body both pickers use. Positioning belongs to the caller. */
export function ModelMenu({
  catalog,
  value,
  allowDefault,
  t,
  onPick,
  onOpenSettings,
}: ModelMenuProps) {
  const tip = useHoverTip()
  const pick = (model: MotaiModelChoice, provider: string, effort?: string): void => {
    onPick({
      provider,
      model: model.id,
      ...(effort ? { reasoningEffort: effort } : {}),
    })
  }

  if (catalog.groups.length === 0) {
    return (
      <div>
        <div className="motai-model-group">{t('modelEmpty')}</div>
        <div style={{ ...noteText, padding: '2px 8px 6px' }}>{t('modelEmptyHint')}</div>
        {onOpenSettings ? (
          <button style={menuItem} onClick={onOpenSettings}>
            {t('modelGoSettings')}
          </button>
        ) : null}
        {tip.node}
      </div>
    )
  }

  return (
    <div>
      {allowDefault ? (
        <>
          <button style={menuItem} onClick={() => onPick(null)}>
            <span className="motai-model-check">{value === null ? '✓' : ''}</span>
            <span style={itemText}>{t('modelFollowDefault')}</span>
            <span style={{ ...metaText, marginLeft: 'auto' }}>
              {modelName(catalog, catalog.default) || '—'}
            </span>
          </button>
          <div style={{ height: 1, background: 'var(--mt-line)', margin: '4px 6px' }} />
        </>
      ) : null}

      {catalog.groups.map((group) => (
        <React.Fragment key={group.id}>
          <div className="motai-model-group">{group.name.toUpperCase()}</div>
          {group.models.map((model) => {
            const on = value !== null && value.model === model.id
            const efforts = model.reasoning?.efforts ?? []
            return (
              <React.Fragment key={`${group.id}:${model.id}`}>
                <button
                  style={menuItem}
                  onClick={() =>
                    pick(model, group.id, model.reasoning?.defaultEffort ?? efforts[0]?.id)
                  }
                >
                  <span className="motai-model-check">{on ? '✓' : ''}</span>
                  <span style={itemText}>{model.name}</span>
                  <span style={{ ...metaText, marginLeft: 'auto', flex: '0 0 auto' }}>
                    {efforts.length > 0 ? t('modelReasoning') : (model.description ?? '')}
                  </span>
                </button>
                {on && efforts.length > 0 ? (
                  <div className="motai-model-efforts">
                    {efforts.map((effort) => (
                      <button
                        key={effort.id}
                        data-on={value?.reasoningEffort === effort.id ? '1' : '0'}
                        {...tip.tip({ label: effort.description ?? effort.name, multiline: true })}
                        onClick={() => pick(model, group.id, effort.id)}
                      >
                        {effort.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </React.Fragment>
            )
          })}
        </React.Fragment>
      ))}

      {catalog.failures.length > 0 ? (
        <>
          <div style={{ height: 1, background: 'var(--mt-line)', margin: '4px 6px' }} />
          {catalog.failures.map((failure) => (
            <div key={failure.id} style={{ ...noteText, padding: '2px 8px' }}>
              ⚠ {failure.name} · {failure.message}
            </div>
          ))}
        </>
      ) : null}

      <div className="motai-model-foot" style={row}>
        <span style={hint}>
          {t('modelNewBookDefault')} {modelName(catalog, catalog.default) || '—'}
        </span>
        <span style={spacer} />
        {onOpenSettings ? (
          <button
            style={{ ...button, height: 20, padding: '0 6px', border: 'none', background: 'transparent', color: 'var(--mt-accent)' }}
            onClick={onOpenSettings}
          >
            {t('modelGoSettings')}
          </button>
        ) : null}
      </div>
      {tip.node}
    </div>
  )
}

export interface ModelCapsuleProps {
  bookId: string
  /** While a turn is in flight the choice is fixed: it belongs to the request. */
  disabled?: boolean
  t: Translate
  /** Shown after a switch so the user knows when it takes effect. */
  onNotice: (message: string) => void
  onError: (message: string) => void
  onOpenSettings?: () => void
}

/**
 * The composer's model capsule.
 *
 * Self-contained on purpose: the project view is already the largest component in
 * the bundle, and a picker that fetches, pins and reports its own failure keeps
 * the writing surface one line longer instead of forty.
 */
export function ModelCapsule({
  bookId,
  disabled,
  t,
  onNotice,
  onError,
  onOpenSettings,
}: ModelCapsuleProps) {
  const tip = useHoverTip()
  const [catalog, setCatalog] = React.useState<ModelCatalogView | null>(null)
  const [open, setOpen] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const trigger = React.useRef<HTMLButtonElement | null>(null)

  const load = React.useCallback(async (): Promise<void> => {
    try {
      setCatalog(await api.models(bookId))
    } catch {
      // A profile without LLM services is not an error the writer can act on here;
      // the settings page reports it, and the capsule simply stays quiet.
      setCatalog(null)
    }
  }, [bookId])

  React.useEffect(() => {
    void load()
  }, [load])

  useDismissOnOutside(open, () => setOpen(false), '.motai-model-menu, .motai-model-capsule')

  const pick = async (selection: MotaiModelSelection | null): Promise<void> => {
    setOpen(false)
    setBusy(true)
    try {
      const next = await api.pinModel({ bookId, pin: selection })
      setCatalog(next)
      onNotice(
        selection === null
          ? t('modelFollowed')
          : `${t('modelSwitched')} ${modelName(next, next.effective)}`,
      )
    } catch (cause) {
      onError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const effective = catalog?.effective ?? null
  const custom = catalog !== null && catalog.book !== null
  const label =
    modelName(catalog, effective) || (catalog === null ? t('modelLoading') : t('modelMissing'))

  return (
    <div style={anchor}>
      <style>{MODEL_CSS}</style>
      <button
        ref={trigger}
        className="motai-model-capsule"
        style={custom ? capsuleOn : capsule}
        data-custom={custom ? '1' : '0'}
        disabled={disabled || busy}
        {...tip.tip({ label: t('modelCapsuleHint') })}
        onClick={() => {
          setOpen((value) => !value)
          if (!open) void load()
        }}
      >
        ◈ {label} <span style={{ color: 'var(--mt-text-3)' }}>▾</span>
      </button>
      <ModelPopover open={open && catalog !== null} trigger={trigger} side="up">
        {catalog ? (
          <ModelMenu
            catalog={catalog}
            value={catalog.book}
            allowDefault
            t={t}
            onPick={(selection) => void pick(selection)}
            {...(onOpenSettings
              ? {
                  onOpenSettings: () => {
                    setOpen(false)
                    onOpenSettings()
                  },
                }
              : {})}
          />
        ) : null}
      </ModelPopover>
      {tip.node}
    </div>
  )
}

export interface ModelFieldProps {
  catalog: ModelCatalogView | null
  value: MotaiModelSelection | null
  t: Translate
  disabled?: boolean
  onChange: (selection: MotaiModelSelection | null) => void
}

/** The settings-page field: the default for books that have not written yet. */
export function ModelField({ catalog, value, t, disabled, onChange }: ModelFieldProps) {
  const [open, setOpen] = React.useState(false)
  const trigger = React.useRef<HTMLButtonElement | null>(null)
  useDismissOnOutside(open, () => setOpen(false), '.motai-model-menu, .motai-model-field')

  if (!catalog) return <span style={noteText}>{t('loading')}</span>
  if (catalog.unavailable) return <span style={noteText}>{t('modelUnavailable')}</span>

  return (
    <div style={{ ...anchor, width: '100%' }}>
      <style>{MODEL_CSS}</style>
      <button
        ref={trigger}
        className="motai-model-field"
        style={field}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        <span style={itemText}>{modelName(catalog, value) || t('modelFollowDefault')}</span>
        <span style={{ marginLeft: 'auto', color: 'var(--mt-text-3)' }}>▾</span>
      </button>
      <ModelPopover open={open} trigger={trigger} side="down">
        <ModelMenu
          catalog={catalog}
          value={value}
          t={t}
          onPick={(selection) => {
            setOpen(false)
            onChange(selection)
          }}
        />
      </ModelPopover>
    </div>
  )
}
