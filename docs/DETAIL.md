# MoTai — a narrative creation workbench inside DSH

**I want to write a book I still recognize at chapter thirty.**

But long books drift: the protagonist gradually turns into someone else, a supporting character quietly gets renamed, a thread planted early never rings again, the timeline knots itself. Hand it to an AI and it tends to homogenize: characters speak the same sensible lines, conflicts follow the same arc, the sentences are clean and polished — and sound lifted from somebody else's book.

**AI is bad at fiction not because it is dumb, but because it has no stance.**

Without a stance it slides toward the average: drift is falling away from the book you set out to write; homogenization is sliding back into everybody's book.

So the stance has to be written into files by you; the agent only carries it out.

That is what MoTai is for: **one work = one directory = one DSH workspace**. Style rules, world rules, the cast index, current cast state, the outline and this chapter's beats, established facts and unresolved foreshadowing are real Markdown / git files on disk. They come along on every writing turn, fixing who this chapter is about, what they want and how it must not be written; individual cast cards are read on demand, and afterwards the cast's changes and new facts are written back. You write; the agent writes with you — and every change it makes comes with a diff, a change card and a version guard.

Novels and scripts share the same story text; audiobooks and comic adaptations come later.

## One story, many forms

| Story text (novel / script) | Audiobook | Comic adaptation |
|:---:|:---:|:---:|
| ✅ Available now | Planned | Planned |

Novels and scripts are both text, so they are not split into two tools; story text, audiobooks and comic adaptations will share one project directory and lore layers. The last two are directions, with no version promised yet. The production desk — multiple forms from one story source — is in development; the "制作" tab at the top of a workspace is disabled for now.

## What it does

The current release focuses on **story text** (novels / scripts) — both use the same manuscript, tree and versioning:

- **Shelf and import**: pick up where you left off, recent changes and a seven-day writing heatmap; covers can be uploaded or generated from the title; books whose folder broke or was renamed can be reattached; `.txt` / `.md` import splits into chapters with a preview before anything is written to disk.
- **Opening guide**: a new book can use the guided flow — five steps for basics, positioning, story core and lead, world, and outline. Every step can be handed to the agent; only the title is required. The writing agent then follows `motai-start` to produce usable rules, cast cards and an outline — prose still waits for you.
- **AI covers**: configure an OpenAI-compatible image service under Settings → Image model (OpenAI, Zhipu BigModel, SiliconFlow, …); when editing a book, generate from the title, author, blurb and one line of extra direction. No text in the picture — MoTai typesets the title, author and seal and stores a 600×800 JPEG in `book.json`; the key lives in the DSH credential store, not in the library.
- **Writing desk**: volume / chapter tree, CodeMirror editor and typeset preview; the chapter header has save, source view (a full-chapter minimap on the right) and editor settings (font, size, line height, measure, auto-indent); settled chapters are read-only by default and continue into the next chapter; resizable three columns, drawers on narrow screens, autosave with conflict notices.
- **In-book search**: `⌘⇧F` searches the whole manuscript and lore, grouped by chapter with context around each hit; `↵` jumps to the hit (cursor at the word's end, hit centered, other hits in that chapter softly highlighted); a lore hit opens that document in the right rail; after a jump the panel collapses into a bar — `↑ ↓` steps through hits.
- **Agent writing**: continue / send (rewrite to what you typed) / review / plan beats / rewrite a selection; sessions queue in order and visibly, and when a session stops to ask, you answer in the panel; continuing a settled chapter becomes "write the next chapter"; rewrites show a before/after first and only land on Accept; the view does not jump.
- **Layered lore**: world, cast, plot, beats and state — and custom layers get their own tab; style rules live in the world layer; AI recognition stages its output first and only what you tick is applied — nothing outside the auto block is touched.
- **Long-form consistency**: thirty chapters in, personalities drift, names change, threads break — memory is not the answer. Style rules, the cast index, current cast state, established facts and unresolved foreshadowing ride along on every writing turn; individual cast cards are read on demand. Read before writing, write state back afterwards, and a review subagent checks names, times, places and what characters already know.
- **Agent-drafted documents**: any document in any layer (built-in or custom) can be generated whole or continued; the draft is previewed first, with a line-by-line comparison, and lands only on Apply; if the original changed during generation you are warned first.
- **Versions and export**: the book folder is a git repository — per-turn snapshots and restore to any version; whole book / volume / chapter as Markdown, plain text or EPUB.
- **Fanqie publishing desk**: queue, plan, ledger and setup; a buffer of scheduled chapters, upload deadlines and overdue warnings; it records only facts you confirm and never uploads automatically.
- **Book skeleton**: the 14 seed documents for new books can be maintained in Settings; contract documents can only be edited, optional ones disabled, custom ones added or removed — and custom layers can be created from the skeleton too.
- **Models and settings**: a writing model per book, library-wide settings, a per-turn snapshot toggle; the settings page saves as you go.
- **Appearance**: interface font and four size steps, reading font and size, line height, measure, auto-indent, shelf cards at 70–160%; changes apply immediately and live on this machine only — they do not go into library backups.

## Install

- **GUI**: sidebar → 插件(Plugins) → 添加插件(Add plugin) → enter `dsh-motai`
- **CLI (desktop)**: `dsh plugin --profile desktop add dsh-motai`
- **CLI (Web)**: `dsh plugin --profile web add dsh-motai`

After installation, 墨台 appears in the sidebar. On every new release the Plugins page marks it as updatable — one click upgrades, with nothing to download again.

Versions and the changelog are authoritative on npm: `https://www.npmjs.com/package/dsh-motai`

## Three steps

1. Open 墨台 in the sidebar → create a book (directly, or with the guided flow) or import an existing manuscript.
2. Press "Open writing session": the book folder becomes a DSH workspace.
3. When you have written a stretch, press continue / review, or just tell the session "write chapter 3 next".

## Where the data lives

The library defaults to `~/Documents/MoTai`; Settings → Library changes the root, and `MOTAI_LIBRARY` pins it when set. Each book is one directory: `book.json`, `README.md`, `world/`, `cast/`, `plot/`, `state/`, `chapters/`, custom layers, plus a disposable `.motai/` (older books keep the previous layout). The whole library can be exported / imported as one zip, without git history or `.motai/` derived data.

## Limits

- 2 MiB per chapter, 4 MiB per request; import up to 64 MB / 5000 chapters, with encoding detected automatically.
- Versions need git. Settings are library-wide; the root can be changed and `MOTAI_LIBRARY` can pin it.
- Appearance lives on this machine only: it does not follow you to another machine or browser, and only built-in font stacks are offered.
- Import only creates a new book and never merges into an existing volume; lore has no separate group manager.
- The publishing desk is bookkeeping only: no platform login is stored, and nothing is uploaded automatically.
- Library backup is capped at 256 MiB; broken books are not exported, and old books replaced into `.motai/trash/` are never cleaned up automatically.
- AI covers need a separately configured image model: the key lives in the DSH credential store, not the library; asynchronous task APIs such as Ark and Bailian are not wired up yet.
