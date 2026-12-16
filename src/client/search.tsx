/**
 * In-book search: one overlay that turns a query into places in the manuscript.
 *
 * Two shapes of the same thing. `panel` is the open search — query, scope tabs, the
 * hits grouped by chapter. `bar` is what it becomes after a jump: the query, the
 * position (`第 2 / 11 处`), and two arrows, so the author can walk from hit to hit
 * without reopening a list over the paragraph they are reading.
 *
 * The panel is a *design* surface, not a data owner: the caller holds the query and
 * the result, and this file only renders and reports intent.
 */

import { uiFont, uiFontCss } from './styles'
import { useHoverTip } from './hover-tip'
import * as React from 'react'
import type { SearchHit, SearchResult, SearchScope } from '../core/search'
import type { Translate } from './ctx'

const CSS = `
.motai-search {
  position: absolute;
  top: 52px;
  left: 50%;
  transform: translateX(-50%);
  width: min(604px, calc(100% - 48px));
  display: flex;
  flex-direction: column;
  background: var(--mt-surface);
  border: 1px solid var(--mt-line-2);
  border-radius: 12px;
  box-shadow: var(--mt-shadow-lift);
  overflow: hidden;
  z-index: 30;
}
.motai-search.bar { top: 44px; border-top-left-radius: 0; border-top-right-radius: 0; }
.motai-search input { font: inherit; }
.motai-search-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 11px;
  border-bottom: 1px solid var(--mt-line);
}
.motai-search.bar .motai-search-head { border-bottom: none; }
.motai-search-query {
  flex: 1 1 auto;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-size: ${uiFontCss(13.5)};
  color: var(--mt-text);
}
.motai-search-query::placeholder { color: var(--mt-text-3); }
/* The overlay already reads as focused; a second ring around the field makes it shout. */
.motai-root .motai-search .motai-search-query:focus-visible { outline: none; box-shadow: none; }
.motai-search-glass { color: var(--mt-text-3); display: inline-flex; }
.motai-search-glass svg { width: 13px; height: 13px; }
.motai-search-x {
  border: none;
  background: transparent;
  color: var(--mt-text-3);
  cursor: pointer;
  font: inherit;
  font-size: ${uiFontCss(12)};
  padding: 0 2px;
}
.motai-search-tabs {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 5px 9px;
  border-bottom: 1px solid var(--mt-line);
  font-size: ${uiFontCss(11.5)};
  color: var(--mt-text-2);
}
.motai-search-tab {
  height: 23px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  font: inherit;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
}
.motai-search-tab.on { background: var(--mt-surface-2); color: var(--mt-text); border-color: var(--mt-line-2); }
.motai-search-tab b { font-weight: 400; color: var(--mt-text-3); font-variant-numeric: tabular-nums; }
.motai-search-side {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--mt-text-3);
  font-size: ${uiFontCss(11)};
  white-space: nowrap;
}
.motai-search-case { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
.motai-search-case input { accent-color: var(--mt-accent); width: 11px; height: 11px; margin: 0; }
.motai-search-list { overflow-y: auto; max-height: 52vh; padding: 4px 0 8px; }
.motai-search-group {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 8px 11px 2px;
  color: var(--mt-text-2);
  font-size: ${uiFontCss(11.5)};
}
.motai-search-group .name { font-family: var(--mt-serif); font-size: ${uiFontCss(13)}; color: var(--mt-text); letter-spacing: 0.03em; }
.motai-search-group .count { margin-left: auto; color: var(--mt-text-3); font-variant-numeric: tabular-nums; }
.motai-search-hit {
  display: block;
  width: 100%;
  text-align: left;
  border: none;
  background: transparent;
  color: var(--mt-text-2);
  font: inherit;
  font-size: ${uiFontCss(12.5)};
  padding: 5px 11px 5px 13px;
  line-height: 1.55;
  cursor: pointer;
  box-shadow: inset 2px 0 0 transparent;
}
.motai-search-hit.on { background: var(--mt-surface-2); color: var(--mt-text); box-shadow: inset 2px 0 0 var(--mt-accent); }
.motai-search-hit mark { background: var(--mt-sel); color: var(--mt-accent); border-radius: 2px; padding: 0 1px; }
.motai-search-hit .where { color: var(--mt-text-3); font-size: ${uiFontCss(11)}; }
.motai-search-empty { padding: 18px 12px 22px; color: var(--mt-text-3); font-size: ${uiFontCss(12.5)}; text-align: center; line-height: 1.9; }
.motai-search-foot {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 11px;
  border-top: 1px solid var(--mt-line);
  color: var(--mt-text-3);
  font-size: ${uiFontCss(11)};
}
.motai-search-foot .right { margin-left: auto; }
.motai-search-position { color: var(--mt-text-2); font-variant-numeric: tabular-nums; }
.motai-search-step {
  width: 22px;
  height: 22px;
  border: 1px solid var(--mt-line-2);
  border-radius: 5px;
  background: var(--mt-surface);
  color: var(--mt-text-2);
  cursor: pointer;
  font: inherit;
  line-height: 1;
}
.motai-search-all {
  height: 22px;
  border: 1px solid var(--mt-line-2);
  border-radius: 5px;
  background: var(--mt-surface);
  color: var(--mt-text-2);
  cursor: pointer;
  font: inherit;
  font-size: ${uiFontCss(11)};
  padding: 0 7px;
}
`

export interface SearchPanelProps {
  query: string
  scope: SearchScope | 'all'
  caseSensitive: boolean
  busy: boolean
  result: SearchResult | null
  /** Index into `result.hits` that the bar is standing on. */
  index: number
  /** Chapters read for this query (shown in the footer, not per hit). */
  chapters: number
  t: Translate
  onQuery: (value: string) => void
  onScope: (scope: SearchScope | 'all') => void
  onCase: (next: boolean) => void
  onPick: (index: number) => void
  onClose: () => void
}

/** The one magnifier in the product: panel header, and the chapter-bar button. */
export function SearchIcon({ size = 13 }: { size?: number }): React.ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      aria-hidden="true"
    >
      <circle cx="7" cy="7" r="4.4" />
      <path d="M10.4 10.4 L14 14" strokeLinecap="round" />
    </svg>
  )
}

function Glass(): React.ReactElement {
  return (
    <span className="motai-search-glass">
      <SearchIcon />
    </span>
  )
}

/** Group consecutive hits of one document, keeping the search's own order. */
function groupHits(hits: SearchHit[]): Array<{ id: string; title: string; group: string; items: Array<{ hit: SearchHit; index: number }> }> {
  const groups: Array<{ id: string; title: string; group: string; items: Array<{ hit: SearchHit; index: number }> }> = []
  hits.forEach((hit, index) => {
    const last = groups[groups.length - 1]
    if (last !== undefined && last.id === hit.id) last.items.push({ hit, index })
    else groups.push({ id: hit.id, title: hit.title, group: hit.group, items: [{ hit, index }] })
  })
  return groups
}

export function SearchPanel({
  query,
  scope,
  caseSensitive,
  busy,
  result,
  index,
  chapters,
  t,
  onQuery,
  onScope,
  onCase,
  onPick,
  onClose,
}: SearchPanelProps): React.ReactElement {
  const tip = useHoverTip()
  const groups = result === null ? [] : groupHits(result.hits)
  const hits = result?.hits.length ?? 0
  const scopes: Array<{ id: SearchScope | 'all'; label: string }> = [
    { id: 'body', label: t('searchBody') },
    { id: 'docs', label: t('searchDocs') },
    { id: 'all', label: t('searchAll') },
  ]
  return (
    <div className="motai-search">
      <style>{CSS}</style>
      <div className="motai-search-head">
        <Glass />
        <input
          className="motai-search-query"
          autoFocus
          value={query}
          placeholder={t('searchPlaceholder')}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
              return
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              if (hits === 0) return
              event.preventDefault()
              const step = event.key === 'ArrowDown' ? 1 : -1
              onPick((index + step + hits) % hits)
              return
            }
            if (event.key === 'Enter') {
              event.preventDefault()
              onPick(index)
            }
          }}
        />
        <button className="motai-search-x" {...tip.tip({ label: t('searchClose') })} onClick={onClose}>✕</button>
      </div>
      <div className="motai-search-tabs">
        {scopes.map((item) => (
          <button
            key={item.id}
            className={`motai-search-tab${scope === item.id ? ' on' : ''}`}
            onClick={() => onScope(item.id)}
          >
            {item.label}
          </button>
        ))}
        <span className="motai-search-side">
          {result === null ? null : (
            <span>{busy ? t('searchSearching') : `${result.total}`}</span>
          )}
          <label className="motai-search-case">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(event) => onCase(event.target.checked)}
            />
            {t('searchCase')}
          </label>
        </span>
      </div>
      <div className="motai-search-list">
        {query.trim().length === 0 ? (
          <div className="motai-search-empty">{t('searchIdle')}</div>
        ) : null}
        {query.trim().length > 0 && result !== null && hits === 0 && !busy ? (
          <div className="motai-search-empty">
            {`${t('searchNoHit')}「${query.trim()}」`}
            <br />
            {scope === 'body' ? t('searchNoHitDocs') : t('searchNoHitBody')}
          </div>
        ) : null}
        {groups.map((group) => (
          <React.Fragment key={group.id}>
            <div className="motai-search-group">
              <span className="name">{group.title}</span>
              <span className="where">{group.group}</span>
              <span className="count">{group.items.length}</span>
            </div>
            {group.items.map(({ hit, index: at }) => (
              <button
                key={`${hit.id}-${hit.offset}`}
                className={`motai-search-hit${at === index ? ' on' : ''}`}
                onClick={() => onPick(at)}
              >
                {hit.before}
                <mark>{hit.match}</mark>
                {hit.after}
                {hit.scope === 'docs' ? <span className="where"> · {t('searchInDoc')}</span> : null}
              </button>
            ))}
          </React.Fragment>
        ))}
      </div>
      <div className="motai-search-foot">
        <span>{t('searchKeys')}</span>
        <span className="right">
          {result === null
            ? null
            : result.truncated
              ? t('searchTruncated')
              : scope === 'docs'
                ? `${result.docs} ${t('searchDocsUnit')}`
                : `${chapters} ${t('searchChaptersUnit')} · ${result.total} ${t('searchHitsUnit')}`}
        </span>
      </div>
      {tip.node}
    </div>
  )
}

export interface SearchBarProps {
  query: string
  result: SearchResult | null
  index: number
  t: Translate
  onStep: (delta: number) => void
  onExpand: () => void
  onClose: () => void
}

/** The collapsed form: where you are, and the two ways to keep going. */
export function SearchBar({
  query,
  result,
  index,
  t,
  onStep,
  onExpand,
  onClose,
}: SearchBarProps): React.ReactElement {
  const tip = useHoverTip()
  const hits = result?.hits ?? []
  const current = hits[index]
  return (
    <div className="motai-search bar">
      <style>{CSS}</style>
      <div className="motai-search-head">
        <Glass />
        <span className="motai-search-query">{query}</span>
        <span className="motai-search-position">
          {hits.length === 0 ? t('searchNoHitShort') : `${index + 1} / ${hits.length}`}
        </span>
        {current === undefined ? null : (
          <span className="where" style={{ color: 'var(--mt-text-3)', fontSize: uiFont(11) }}>
            {current.title}
          </span>
        )}
        <button className="motai-search-step" {...tip.tip({ label: t('searchPrev') })} onClick={() => onStep(-1)}>↑</button>
        <button className="motai-search-step" {...tip.tip({ label: t('searchNext') })} onClick={() => onStep(1)}>↓</button>
        <button className="motai-search-all" onClick={onExpand}>
          {`${t('searchAllHits')} ${hits.length}`}
        </button>
        <button className="motai-search-x" {...tip.tip({ label: t('searchClose') })} onClick={onClose}>✕</button>
      </div>
      {tip.node}
    </div>
  )
}
