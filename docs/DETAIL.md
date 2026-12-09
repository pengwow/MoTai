![The MoTai shelf, photographed: a "continue reading" card for 长夜将尽 (vol-01 · chapter 1 · 2633 words), two book cards for 望春台 and 长夜将尽 each with a "continue" button, a dashed "new book" card, a "recent changes" list on the left and a seven-day "5 chapters" bar chart on the right](shot-shelf.png)

# MoTai — a narrative creation workbench inside DSH

One project = one directory = one DSH workspace. Chapters are real Markdown files on disk; the plugin keeps no
hidden database. The agent edits prose with the **native file tools**, so DSH's per-turn change cards, diffs and
version guards all apply.

The current release focuses on story text; novels and scripts share the same manuscript, tree and versioning.
Audiobooks and comic adaptations come next.

## What it does

- **Shelf landing**: a "continue reading" card jumps straight back to the chapter you left, "recent changes" lists
  the last-touched chapters across the library, and a seven-day activity strip shows how many chapters moved each
  day. Book cards carry a cover — uploaded (downscaled to 480×640 JPEG in the browser) or generated as an SVG from
  the title; creating and editing a book share one form (cover / title / author / tags / blurb) stored in `book.json`.
- **Bookshelf**: the whole card opens a book, hover `⋯` renames or deletes, a dashed card creates one, and
  "↥ Import" brings in an existing manuscript (`.txt`/`.md`, up to 64 MB) with a chunked upload and a
  split preview before anything is written.
- **Writing desk**: volume/chapter tree on the left, CodeMirror Markdown editor and live preview in the middle,
  a composer at the bottom, and a right rail (a layered book shows world / cast / plot / beats / state /
  versions, plus one tab per custom layer; an older book keeps lore / outline / progress / cast / versions). Autosave is guarded
  by an `etag`, so an external change surfaces an inline conflict bar instead of losing words.
- **Layer recognition**: every content tab (world / cast / plot / beats / state) has a "Recognize" button that
  reads the manuscript and fills that layer — the path for an imported book, or one whose layers stopped a
  hundred chapters ago. One batch is 20 chapters; the run stops there and you resume by hand. Output is staged
  under `.motai/analysis/`, never written into the book: the pane lists each file as new / updated / `+N −M`,
  shows a line diff of the AI block only, and "Apply selected" writes the chosen files and takes one snapshot.
  AI edits live between `<!-- motai:auto:begin -->` and `<!-- motai:auto:end -->`; everything outside is
  untouched. One reading feeds four layers through per-chapter extract cards, the pass runs in its own session
  so the manuscript stays writable, and a guess that the text does not support goes to `report.md` instead of
  into canon.
- **Agent writing**: `continue` / `review` / `plan beats` / `rewrite selection` are delivered to a per-book
  "墨台写作" session (files, search, terminal, skills, subagents) with the current chapter, the previous two,
  the outline, progress and the lore index in the prompt.
- **No detour on send**: those four actions (and `⌘J`) stay on the writing desk. The request is queued in the
  session, a receipt appears above the composer ("sent to the writing session · open it", only a click leaves),
  the session's answer is shown in place — so a review is readable without changing panels — and a chapter the
  agent actually rewrote is synced into the editor unless there are unsaved edits. Leaving MoTai (conversation,
  reload, app restart) and coming back restores the same book, chapter, preview and rail tab.
- **One directory per rail tab**: the pane lists that layer's files; a row opens the document pane, rendered
  rather than raw — one heading, quotes as callouts, cinnabar list numbers — because an index you cannot read
  at 300px is not an index. A table wider than three columns becomes one card per row (first cell is the name,
  the rest are labelled lines), so 人物索引 needs no sideways scrolling. 「编辑」 shows the Markdown itself with
  the syntax marks faded, `⌘S` saves, `Esc` returns to reading, and the file on disk is the same `.md` either
  way. "＋ New" creates the next numbered file in the layer (an arc sheet, a cast card, or a note — the title is
  its first heading), `⋯` deletes one, and a deleted seed document stays visible as "missing" with a "Restore"
  button that rewrites the template. Cast cards are grouped by `tier: S/A/B/C`. **Style discipline**
  (`world/style.md`) is simply one row in the world tab — there is only ever one, so it does not deserve a tab
  of its own. The navigation page (`README.md`) is not a layer, so it opens from the title row's
  `⋯ → Project map…`.
- **Custom layers**: any top-level directory that holds Markdown (or an `_layer.json`) is a layer, so a
  `research/` directory becomes a rail tab named by its declaration — no Client change, and no more "the file
  exists but the panel cannot show it". The declaration is `{ "title": …, "hint": … }` (title ≤ 24 characters,
  hint ≤ 120; broken JSON falls back to the directory name), it is metadata rather than a document, and it
  never enters recognition. A custom layer's tab lists its files like any other, but carries no "Recognize"
  (that pass owns the five built-in layers) and no "Refresh chapter" (state only); its content is not injected
  into the per-chapter prompt — the prompt gets one line naming it, and the agent reads a file on demand
  through `motai_context`.
- **Book skeleton** (Settings → "Edit skeleton"): the fourteen documents a new layered book is created from are
  one **library-level** skeleton, and only books created from then on are affected. Rows are grouped by layer and
  carry a tier: **contract** documents (`README.md`, `world/rules.md`, `cast/index.md`, `plot/outline.md`, the five
  `state/` files and `chapters/_template.md` — the writing protocol, the skills and the recognition pass all read
  these by path) can be reworded but never removed; **optional** ones (timeline, clue ledger, plot state machine,
  style discipline) can be turned off and stay listed, greyed, with a "Restore"; **custom** documents are yours to
  add or delete. A document opens in the same read-first pane, and the first save copies the whole built-in set to
  `<library>/.motai/skeleton/`, which every later book is generated from. "Extract from a book" turns an existing
  book into a template — structure only (headings kept, prose cleared) or with its content — shown as a preview
  (each row says new or overwrite) before it replaces the set; cast cards, volume arcs and per-chapter beat sheets
  stay out of a skeleton. "Restore built-ins" drops the custom directory. **New layer** in the same toolbar
  writes the directory, its `_layer.json` and one starter document (a layer with no Markdown would be a
  directory nothing lists); the group header's `⋯` renames it or rewrites its hint, and deleting it takes its
  documents with it. A skeleton holds at most four custom layers; a hand-written directory still counts as a
  layer, so old books are never migrated. Existing books are never touched.
- **Resizable columns**: the tree keeps 180–420px and the rail 260–640px — wide enough for a reference
  document, which the rail can afford because it collapses to a 48px strip. Drag the hairline between them
  (double-click resets to 234 / 300, `←/→` nudges 16px, `Shift` 64px). The manuscript always keeps 420px, so a
  narrow window shrinks the rail to 260 first and the tree to 180 after that. Widths are remembered in
  `motai.memory.v1` and survive a reload or restart; drawers on narrow screens do not resize.
- **Beats**: each chapter has a beat sheet under `setting/beats/`, mirrored by path so renaming or moving the
  chapter moves it too; continuation prompts read it when present.
- **Lore**: grouped entries with aliases and a display level (`name` / `brief` / `full`), injected on a byte budget.
- **Selection rewrite review**: 「rewrite selection」 never edits the file. The prompt asks the session for the
  fragment only (between `<<<改写` / `>>>`), and a review bar appears **above the article**: the selected text on
  the left with dropped words struck through, the proposal on the right with added words washed in cinnabar, and a
  count line ("23 → 43 words · 58% kept"). `⌘↩` / "Accept and save" writes the chapter and takes a
  `采纳改写：…` snapshot; `Esc` / "Reject" writes nothing at all — no revert, no half-finished turn in the book's
  git history. Below 1000px the two columns stack.
- **Rewrite proposal card**: a full-chapter rewrite is offered as a card (title, intent, the whole new text);
  applying writes it and takes a snapshot, dismissing leaves the chapter untouched, and a chapter changed meanwhile is refused.
- **Versions**: every book directory is a git repository; the agent's turn commits automatically, and any version
  can be restored (with an automatic snapshot first).
- **Export**: whole book / one volume / one chapter, as Markdown or plain text, plus EPUB for the whole book.
- **Publish desk (Fanqie serial)**: `⋯ → Publish desk…` on the book title row, next to Export. The queue sorts
  chapters by upload deadline and flags overdue ones, local text that changed after upload, scheduled chapters that
  should be confirmed live, and rejections; Plan sets release times, chapters per slot, weekdays, upload lead,
  buffer target and exception dates, with the next six slots previewed on the right; Ledger keeps the history of
  deleted chapters too; Setup records the platform category, tags, title/blurb overrides, URL, five milestones and
  soft thresholds. The plan and per-chapter state live in `publish.json` at the book root, so they travel with the
  book's git history; the header shows a 「存稿 N/M」 buffer pill. A publish pack exports ready chapters as plain
  text, and "Copy text" works in any state. Uploading stays manual in Fanqie's writer backend — MoTai stores no
  platform login, scrapes no pages and never clicks publish. The optional daily reminder is off by default and,
  when on, a DSH automation task posts a read-only nudge at 09:00.
- **AI cover** (paused in this version — the button is greyed out until the author releases it): "Draw cover with AI" in the book form hands the job to that book's writing agent. It reads the
  title, author and blurb (plus an optional one-line note), draws `<book>/.motai/covers/cover.svg`, and the panel
  picks the file up within 1.5s, showing it in the preview; nothing is written into `book.json` until you press
  Save. When nothing arrives it says so instead of guessing: it stops after two minutes and offers "Fetch again".
  The cover travels as a file because an agent cannot hand image bytes back through a chat answer.
- **Unreadable book folders**: the shelf is a scan of the library root, so a `book.json` that broke — or a folder
  renamed after the book was created — used to make the whole book disappear from the shelf. Such folders are now
  listed at the top of the shelf (folder, reason, how many chapters are inside) with an "Add to shelf" button that
  only rewrites `book.json` to match the folder. Prose, beats, lore and artwork stay where they are. A renamed
  book gets a fresh writing session: a session's working directory is the book folder, so the old binding would
  point at a path that no longer exists; the old conversation stays in the session list.
- **Model choice**: the capsule at the composer's right switches the model for *this book* — the choice lives in
  `book.json` (`model`), is synced into the session on the next request (and skipped when it already matches), and
  turns accent-coloured when it differs from the default. The settings page's "default model" only seeds a book the
  first time it opens a writing session, so changing it later never moves a book already writing. The list is grouped
  by provider, a model with several reasoning efforts expands into low / medium / high in place, and a provider whose
  model list cannot be read leaves a warning row instead of silently losing models.
- **Settings**: default model, autosave delay, lore budget, default export format, per-turn snapshots.

## Screens

The model list on the writing desk: the capsule at the composer's right opens it, grouped by provider, with "follow
the default" at the top and the current model ticked and expanded into its Off / Low / High / Max reasoning efforts.
An accent-coloured capsule means this book's model differs from the settings default.

![The MoTai model list: "follow the default DeepSeek-V4.1-Flash" on the first row, then groups for DEEPSEEK and ZXSK, with DeepSeek-V4.1-Flash ticked and its Off / Low / High / Max reasoning efforts expanded, and a "reasoning adjustable" note on each row](shot-model-menu.png)

The book form — one form for creating and editing: cover preview on the left (upload an image or generate an SVG
from the title), then title / author / tags / blurb, and the AI cover row at the bottom, where one line of
direction goes to that book's writing agent.

![The MoTai "edit book" form: a dark cover preview for 长夜将尽 on the left; title, optional author, tags added with Enter (up to 8), a 0 / 200 blurb, and the AI cover row ("what should it look like" plus "draw cover with AI"); cancel and save at the bottom](shot-book-form.png)

A selection rewrite: the answer is the comparison bar above the article — the selected text on the left with dropped
words struck through, the proposal on the right with kept and added words washed in cinnabar, and a count line
("66 → 55 words · 69% kept"). `⌘↩` or "Accept and save" writes the file; `Esc` or "Reject" touches nothing.

![The MoTai rewrite comparison bar: "before" on the left is the selected sentence with removed words struck through, "after" on the right is the proposal with kept and added characters washed in cinnabar, with "66 → 55 words · 69% kept" and "accept and save" at the top right, over a chapter whose selected paragraph is tinted](shot-rewrite.png)

## Three steps

1. Sidebar entry "墨台" → create a book (or import one).
2. "Open writing session": the book folder becomes a DSH workspace and a writer-preset session is created.
3. Write a while, then hit continue/review — or just tell the session "write chapter 3".

## Where the data lives

Default library root is `~/Documents/MoTai`. Precedence is `MOTAI_LIBRARY` > `~/.motai/config.json` (`MOTAI_CONFIG_FILE` moves that file) > the default. Settings → Library can change it with immediate effect; no restart. When `MOTAI_LIBRARY` is set, the page only reports it and locks editing.

```
<library>/b_xxxxxxxx/
├── book.json            # title / author / cover colour / schemaVersion
├── publish.json         # release plan / platform profile / per-chapter state / log (publish desk, in git)
├── README.md            # project map: what each of the six layers holds
├── world/               # ① truth: rules.md, timeline.md, clues.md, arcs/*.md (side A / side B)
├── cast/                # ② people: index.md by tier + one card per character
├── plot/                # ③ skeleton: outline.md, state-machine.md, beats/ (mirrored by chapter)
├── state/               # ④ live state: facts, cast-state, foreshadowing, hooks, tropes
├── chapters/            # ⑤ prose: _template.md + vol-01/ch-0001-chapter-one.md
└── .motai/              # derived: stats.json, state.json, covers (safe to delete)
```

New books are seeded with this skeleton (`schemaVersion: 2`). Books created before it keep the old
`setting/` tree (outline / progress / character-states / style + `lore/` + `beats/`); both layouts
are read, and nothing is migrated behind your back.

### Changing the library

Settings → Library → Change… picks a new folder. A switch only changes where MoTai points: books are never moved
or copied, and the old folder stays exactly as it was. An empty new library receives the saved settings and the
custom book skeleton. Writing sessions opened before the switch keep reading and writing their original library via
their cwd, even if the new library holds a book with the same id. `MOTAI_LIBRARY` still wins; when set, the
settings page only reports it.

### Backup and restore

Settings → Library → Export library… writes one zip to a chosen folder (`MoTai-YYYY-MM-DD.zip`, with `-2` on a
name collision). It holds `motai-library.json`, every readable book as-is, and `library/skeleton/`; it does **not**
include `.git/` history, `.motai/` derived data, settings, sessions or the recent list. Broken books (`book.json`
missing, unreadable, or id mismatched) are left out and listed in `warnings`.

Import library… uploads that zip in slices and previews it read-only (title, author, chapters, words, conflicts)
before committing book by book. A book with the same id is skipped by default; checking Replace moves the old book
to `<library>/.motai/trash/<timestamp>/<id>/`, installs the new one and makes one git snapshot. One failed book does
not stop the others, and the staged zip is kept so “Retry failed” can retry just those. The package cap is 256 MiB;
trash is never cleaned automatically.

## Limits

- 2 MiB per chapter, 4 MiB per request; import up to 64 MB and 5000 chapters, with automatic encoding detection
  (no manual override) and four built-in split rules.
- Volumes keep ASCII ids like `vol-02` with a separate display name; chapters can be dragged or moved up/down, and
  numbering is rewritten for you.
- Version history needs `git` on the machine; without it writing still works, just without history.
- Settings are library-wide and only one library is active at a time; the root can be changed in Settings unless `MOTAI_LIBRARY` pins it.
- Import only creates a new book (it never merges into an existing volume); lore has no separate group manager; the
  blurb has no AI polish yet (the cover does).
- Backup caps: 256 MiB package, 512 MiB content, 64 MiB per file, 100k entries. Broken books are not exported, and
  books moved to `.motai/trash/` by a replace are never cleaned automatically.
- The publish desk is bookkeeping only: no Fanqie login or cookies, no writer-backend scraping, no automatic
  publishing. You mark what actually went live; if the local text changed after upload the row says so. Signing,
  listing rules and revenue share stay with Fanqie.
- The client is one ~918 KB bundle (940 KB on disk, gzip 301 KB; CodeMirror 6 + markdown-it, minified),
  cached after the first load.

Full design and implementation notes: `docs/specs/2026-12-08-motai-design-v0.3.md`; feature reference: `docs/FEATURES.md`; overview: `README.md`.
