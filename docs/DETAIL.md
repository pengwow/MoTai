# MoTai — a narrative creation workbench inside DSH

MoTai treats a work as a long-lived project: **one project = one directory = one DSH workspace**. Prose, setting sheets, characters, beats and versions are real Markdown / git files on disk — readable, editable and portable at any time. The agent edits prose with native file tools, so every change comes with a diff, a change card and a version guard.

The current release focuses on **story text**: novels and scripts share the same manuscript, tree and versioning — not two separate tools. The same source material will later extend to **audiobooks and comic adaptations**.

## What it does

- **Shelf and import**: continue reading, recent changes and seven-day activity; covers uploaded or generated from the title; books whose folder broke or was renamed can be adopted back; `.txt` / `.md` import with a split preview, up to 64 MB per file.
- **Writing desk**: volume / chapter tree, CodeMirror editor and typeset preview; resizable columns, drawers on narrow screens, autosave with conflict feedback.
- **Agent writing**: continue (a settled chapter continues into the next one), send what you typed as the request
  itself, review, plan beats and rewrite selection; requests stay on the desk and answers appear in place.
- **Rewrite review**: select a passage, write the request in place; a before/after bar appears above the article, and only Accept writes.
- **Draft documents with the agent**: any document in any layer (built-in or custom) can be generated whole or continued; the draft is previewed and compared first, and nothing touches the document before Apply.
- **Six-layer lore**: world, cast, plot, beats and state; recognition stages its output first, applies only what you tick, and never touches text outside the auto block.
- **Versions and export**: every book folder is a git repository with per-turn snapshots and restore; whole book / volume / chapter as Markdown, plain text or EPUB.
- **Fanqie publish desk**: queue, plan, ledger and setup, with buffer and deadline warnings.
- **Book skeleton, custom layers and settings**: maintain the fourteen seed documents, turn a top-level folder into a custom layer, pick a model per book and set library-wide preferences.
- **Opening guide (optional)**: create a book directly, or take five guided steps — basics, positioning (scene / length / genre / point of view / temperature, plus source work and CP tier for fanfic), story and lead, the three world layers, and the outline. Every step except the basics can be handed to the agent; leaving the genre empty and pressing Next hands positioning over automatically and keeps the chosen scene, length, POV and temperature. The answers go to `.motai/guide.json`; the writing agent loads the `motai-start` skill and turns the empty skeleton into world rules, five-dimension cast cards, an outline and chapter-one beats. Prose still waits for you. A strip in the desk reports progress; skipping the guide is the old direct form.

## Three steps

1. Open "墨台" in the sidebar, then create a book (directly, or with the guided steps) or import one.
2. Press "Open writing session": the book folder becomes a DSH workspace.
3. Write a while, then hit continue / review, or tell the session "write chapter 3".

## Where the data lives

The library defaults to `~/Documents/MoTai`; Settings → Library can change the root, and `MOTAI_LIBRARY` pins it. Each book is one folder: `book.json`, `world/`, `cast/`, `plot/`, `state/`, `chapters/` and a disposable `.motai/`. Settings can also export or import the whole library as a zip, without git history or `.motai/` derived data. Appearance (font family, interface size, reading size/leading/measure) is a **per-device** preference kept in browser `localStorage`; it is not part of the library or a backup.

## Limits

- 2 MiB per chapter, 4 MiB per request; import up to 64 MB and 5000 chapters, with automatic encoding detection.
- Version history needs git.
- Settings are library-wide; the root can be changed unless `MOTAI_LIBRARY` pins it.
- Appearance is device-local: it does not follow you to another machine or browser, and only built-in font stacks are offered.
- Import only creates a new book (never merges into an existing volume); lore has no separate group manager.
- The publish desk is bookkeeping only: no platform login is stored and nothing is uploaded automatically.
- Library backup is capped at 256 MiB; broken books are left out, and books moved to `.motai/trash/` by a replace are never cleaned automatically.
- AI covers need a separately configured image model: its key lives in the DSH credential store, not the library, and async task APIs are not wired yet.
