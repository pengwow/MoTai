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

/**
 * The Web profile's workspace/session navigation service.
 *
 * Reached through `ctx.get('uiWorkspace')` rather than `ctx.uiWorkspace`: Cordis
 * throws on an uninjected service property, and this bundle must keep working in
 * a profile that does not mount the workspace UI (the panel then just reports
 * that opening a writing session is unavailable).
 */
export interface UiWorkspaceService {
  /** Connect a workspace and open its session, creating/reusing it with `options.agentPreset`. */
  openWorkspace(
    workspaceId: string,
    beforeOpen?: (sessionId: string) => void,
    options?: { agentPreset?: string },
  ): Promise<void>
  /** Resolve the session a new conversation in this workspace would use. */
  connectWorkspace(workspaceId: string, options?: { agentPreset?: string }): Promise<string>
  /** Select an existing session and show its conversation. */
  openSession(target: string): void
  /** Host-native folder picker; absent in profiles without the workspace UI. */
  pickDirectory?(): Promise<string | null>
}

export interface ClientContext {
  slots: SlotsService
  locale: LocaleService
  layout: LayoutService
  /** Look up a service without declaring it as a hard dependency. */
  get<T>(name: string): T | undefined
  effect(run: () => (() => void) | void): () => void
  /**
   * Run `callback` once every listed service exists, and dispose its effects when
   * one disappears.
   *
   * Unlike the bundle's own `inject` list this is optional: the callback simply
   * never runs in a profile that does not mount the providing plugin, and the
   * rest of the panel stays. Used for the action-cards body registry.
   */
  inject(deps: readonly string[], callback: (ctx: ClientContext) => void): unknown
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
