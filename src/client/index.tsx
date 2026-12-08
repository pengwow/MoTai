/**
 * Client half entry: registers the sidebar entry and the central panel.
 *
 * Built to `client.js` as a `window.__ModuleLoader__.load({ id, factory })`
 * artifact; the factory returns this module's exports (`inject`, `apply`). The id
 * must equal the package name.
 *
 * Registration target per docs/specs/2026-12-08-motai-design-v0.3.md §11.2:
 * - `sidebar.panellist` — global panel list; clicking a row makes the host call
 *   `layout.selectPanel(id)`, so the panellist `id` and the `main` key are both
 *   `motai` and no manual selection call is needed.
 * - `main` — keyed by that same id; a non-`conversation` key receives no Session
 *   binding, which is what a global writing platform wants.
 */
import type { PanelIconProps } from './icon'
import type { ClientContext } from './ctx'
import { registerProposalCard } from './card'
import { dict } from './i18n'
import { PanelIcon } from './icon'
import { MotaiPanel } from './panel'

export const inject = ['slots', 'locale', 'layout']

export function apply(ctx: ClientContext) {
  ctx.effect(() => ctx.locale.register('motai', dict))

  // Body of the `motai/write-proposal` card below an answer. Optional: the shared
  // frame draws a dismiss-only card when no body is registered (see card.tsx).
  registerProposalCard(ctx)

  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register<PanelIconProps>(
      {
        name: 'sidebar.panellist',
        id: 'motai',
        order: -10,
        label: () => ctx.locale.bind('motai')('title'),
      },
      ({ size, active }) => <PanelIcon size={size} active={active} />,
    ),
  )

  ctx.slots.inject('main', () =>
    ctx.slots.register<Record<string, unknown>>({ name: 'main', key: 'motai' }, () => (
      <MotaiPanel ctx={ctx} />
    )),
  )
}
