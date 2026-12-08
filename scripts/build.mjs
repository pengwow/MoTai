/**
 * Builds both halves of the bundle.
 *
 * - Host half  → `index.js`  (ESM, bundled, no runtime imports)
 * - Preset half → `preset.js` (ESM; mounted inside the `motai-writer` preset)
 * - Client half → `client.js` (classic script registering a lazy CJS factory)
 *
 * The Client artifact is NOT an ES module: the Web page's module loader only
 * accepts `window.__ModuleLoader__.load({ id, factory })`, and the factory must
 * return the Cordis plugin exports. React and the JSX runtime come from the
 * frozen platform module table, so they stay external and resolve through the
 * `require` passed into the factory.
 */
import { build } from 'esbuild'

const shared = {
  bundle: true,
  logLevel: 'info',
  sourcemap: false,
  legalComments: 'none',
}

await build({
  ...shared,
  entryPoints: ['src/host/index.ts'],
  outfile: 'index.js',
  format: 'esm',
  platform: 'node',
  target: ['node20'],
  packages: 'external',
})

await build({
  ...shared,
  entryPoints: ['src/preset/index.ts'],
  outfile: 'preset.js',
  format: 'esm',
  platform: 'node',
  target: ['node20'],
  packages: 'external',
})

await build({
  ...shared,
  entryPoints: ['src/client/index.tsx'],
  outfile: 'client.js',
  format: 'cjs',
  platform: 'browser',
  target: ['es2020'],
  jsx: 'automatic',
  // Exactly what the frozen client module table provides (the web runtime's map
  // lists these five). Anything else must be bundled or it would resolve to nothing.
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'],
  banner: {
    js: [
      'window.__ModuleLoader__.load({',
      "  id: '@local/motai',",
      '  factory(require) {',
      '    var module = { exports: {} };',
    ].join('\n'),
  },
  footer: {
    js: ['    return module.exports;', '  },', '});'].join('\n'),
  },
})
