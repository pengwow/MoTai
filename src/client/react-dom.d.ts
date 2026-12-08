/**
 * Type shim for the one symbol this bundle takes from `react-dom`.
 *
 * `react-dom` is deliberately **not** a dependency of this bundle: it arrives
 * through the Harness' frozen client module table (the web runtime's module map
 * lists `react`, `react/jsx-runtime`, `react-dom`, `react-dom/client`, …), so a
 * `require('react-dom')` inside `client.js` resolves at runtime. Installing the
 * package here would add a second React copy to the build and buy nothing.
 *
 * Only `createPortal` is used — the model menu has to escape the composer's
 * `overflow: auto`, which clips any absolutely positioned child.
 */
declare module 'react-dom' {
  import type { ReactNode, ReactPortal } from 'react'

  export function createPortal(children: ReactNode, container: Element | DocumentFragment): ReactPortal
}
