/**
 * Minimal typed view of the browser-side Cordis context this bundle uses.
 *
 * The bundle is hand-written and never imports Harness Client packages (see
 * docs/specs/2026-12-08-motai-design-v0.3.md §11.6 and DSH's own guidance), so
 * these are the only shapes the Client half depends on.
 */
import * as React from 'react'

export type Translate = (key: string) => string

export interface LocaleSnapshotLike {
  id?: string
}

export interface LocaleService {
  /** Both `zh` and `en` are baseline locales; the host picks one for display. */
  register(ns: string, dicts: Record<string, Record<string, string>>): () => void
  bind(ns: string): Translate
  subscribe(listener: () => void): () => void
  getLocale(): LocaleSnapshotLike
}

export interface SlotsService {
  /** Registrations inside the callback are disposed with the owner declaration. */
  inject(ownerKey: string, callback: () => () => void): () => void
  register<Props>(
    options: Record<string, unknown>,
    component: (props: Props) => React.ReactElement | null,
  ): () => void
}

export interface LayoutService {
  /** `null` returns to the Conversation panel. */
  selectPanel(panelId: string | null): void
}

export interface UiWorkspaceService {
  openWorkspace(workspaceId: string): Promise<void>
}

export interface ClientContext {
  slots: SlotsService
  locale: LocaleService
  layout: LayoutService
  /** Present in the Web profile; opening a writing session degrades when absent. */
  uiWorkspace?: UiWorkspaceService
  effect(run: () => (() => void) | void): () => void
}

/**
 * Translate through the active locale and re-render when it changes.
 *
 * The locale service exposes `subscribe`, so a plain force-update is enough and
 * no state library is involved.
 */
export function useTranslate(ctx: ClientContext): Translate {
  const [, force] = React.useReducer((n: number) => n + 1, 0)
  React.useEffect(() => ctx.locale.subscribe(() => force()), [ctx])
  return ctx.locale.bind('motai')
}

/** `zh` unless the active locale id is English. */
export function useLocaleId(ctx: ClientContext): 'zh' | 'en' {
  const [, force] = React.useReducer((n: number) => n + 1, 0)
  React.useEffect(() => ctx.locale.subscribe(() => force()), [ctx])
  const id = ctx.locale.getLocale()?.id ?? 'zh'
  return id.toLowerCase().startsWith('en') ? 'en' : 'zh'
}
