/**
 * Minimal typed view of the browser-side Cordis context this bundle uses.
 *
 * The bundle is hand-written and never imports Harness Client packages (see
 * docs/specs/2026-12-08-motai-design-v0.3.md §11.6 and DSH's own guidance), so
 * these are the only shapes the Client half depends on.
 */
import * as React from 'react'

export type Translate = (key: string) => string

export interface LocaleService {
  /** Both `zh` and `en` are baseline locales; the host picks one for display. */
  register(ns: string, dicts: Record<string, Record<string, string>>): () => void
  bind(ns: string): Translate
  subscribe(listener: () => void): () => void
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

export interface ClientContext {
  slots: SlotsService
  locale: LocaleService
  layout: LayoutService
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
