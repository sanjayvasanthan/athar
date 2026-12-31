# Athar — architecture notes

This document explains the main technical decisions and how the pieces fit together. It is meant for
whoever maintains or extends the application.

## Why this stack

Athar's hardest requirements are typographic: paginated documents, Arabic with full ḥarakāt mixed with
English and transliteration, handwriting on top of text, PDF reading, and PDF export that preserves all of
it. A browser engine already solves most of that well — text shaping (HarfBuzz), the bidirectional
algorithm, per-glyph font fallback, pointer events with stylus pressure, and a print pipeline that embeds
fonts. **Electron** packages that engine as a Windows desktop application with local file access.

Alternatives considered:

- **Native Windows UI (WPF / WinUI).** Good platform integration, but rich-text controls with complex
  script support, pagination, custom inline components and PDF export would all have to be assembled from
  parts that do not share a layout engine.
- **Tauri (system WebView2).** Smaller installer, but rendering would depend on whichever WebView version
  is installed, and the note export relies on Chromium's print-to-PDF behaving identically to what is on
  screen. Bundling Chromium makes layout reproducible.

Storage is **plain JSON files** rather than an embedded database: a note is one self-contained file, writes
are atomic, backups are a zip of a folder, and there is no native module that must be rebuilt for each
Electron release. Search reads plain-text sidecar files that are kept beside each document.

## Processes

```
┌─────────────────────────────┐     typed IPC (src/shared/ipc.ts)    ┌───────────────────────────────┐
│ Main process (Node)         │ ◄──────────────────────────────────► │ Renderer (sandboxed, no Node) │
│  storage · search · backup  │      preload bridge: window.athar     │  React interface              │
│  export · PDF protocol      │                                       │  editor · reader · ink        │
└─────────────────────────────┘                                       └───────────────────────────────┘
```

- The renderer runs with `contextIsolation`, `sandbox` and no Node integration. Its only route to the
  system is `window.athar.api`, whose methods are declared once in `src/shared/ipc.ts`; the main-process
  handler table and the preload bridge are both generated from that list, so the three cannot drift apart.
- Imported PDFs are served to the reader over a custom `athar-pdf://` scheme with HTTP range support, so
  a large book is read from disk piece by piece rather than loaded into memory.
- The packaged app applies a strict Content-Security-Policy; nothing is fetched from the network.

## Data model and storage (`src/shared`, `src/main/storage`)

- `index.json` lists every folder and document (`LibraryItem`: id, kind, name, parent, timestamps, pinned,
  deletedAt). Folder structure is just `parentId` links, so any nesting is possible. Deleting sets
  `deletedAt` (the Trash); permanent deletion removes the files.
- A note is `notes/<id>.json`: the ProseMirror document, page setup, formatting, and handwriting keyed by
  page. `notes/<id>.txt` is a plain-text copy for search.
- A PDF is `pdfs/<id>.pdf`, copied once at import and never written again. Annotations, bookmarks and the
  reading position live in `pdfs/<id>.state.json`; extracted page text in `pdfs/<id>.text.json`.
- **Atomic writes** (`atomic.ts`): data is written to a temporary file, flushed, then renamed over the
  target, and the previous version is kept as `.bak`. A crash can lose at most the last autosave interval,
  never corrupt a document. Readers fall back to the `.bak` copy if the main file is unreadable.
- **Recovery** (`recover.ts`): if `index.json` and its `.bak` are both damaged, the index is rebuilt from whatever
  entries are still whole plus the note and book files on disk. Damaged files are kept as `.damaged`. A file that
  exists but cannot be read stops the start with an explanation; it is never treated as empty.
- **Schema versions** (`migrations.ts`): every file records a `schemaVersion`. To change the format, bump
  `SCHEMA_VERSION` and add a migration step; files are upgraded when read.
- Ids are UUIDs and are validated before being used in a path.

## The note editor (`src/renderer/src/features/editor`)

The editor is Tiptap (ProseMirror) with custom extensions in `extensions/`:

| Extension | Role |
| --- | --- |
| `pagination.ts` | Page layout (below) |
| `footnote.ts` | Footnotes as inline nodes with editable content |
| `islamic.ts` | Qur'an / ḥadīth / scholar blocks, shaded box, page break |
| `formatting.ts` | Font family and size, paragraph direction and spacing, the honorific mark |
| `find.ts` | Find and replace with diacritic-insensitive matching |
| `docs.ts` | Comment highlights, table of contents, page-number field |
| `tables.ts` | Table properties, sorting and column commands |

### Saving

`state/autosave.ts` saves every open document (notes, templates and PDF annotations): a short delay after a change,
one write at a time, and repeated attempts when a write fails. `state/closing.ts` is the one place that saves
everything before the window closes, reloads or restores a backup, and asks if something could not be saved.
`shared/plainText.ts` works out the search text from a note's saved content; an end-to-end check compares it with the
editor's own.

### Undo across text, page setup and drawings

`pageHistory.ts` keeps changes made outside the text (margins, page colour, whole pages) in order with the editor's own
undo history. Adding, moving or deleting a page is one step that re-numbers the drawings together with the text;
`pageOps.ts` describes it as a change and its reverse, so drawings made in between are kept.

### Pagination

A note is one continuous document; there are no page nodes. The pagination plugin measures the rendered
blocks and inserts invisible **spacer decorations** wherever content would cross the bottom of a page, so
the following content starts at the top of the next page:

1. Collect the units that can move: paragraphs, list items, table rows, quotation blocks.
2. Flow them down the pages. A unit that does not fit is split between lines (the first character of a
   line is found by bisecting rendered coordinates) or moved whole; headings are kept with what follows;
   a page-break node forces a new page.
3. Footnotes reduce the space available on the page that holds their reference. Their text, which lives in
   the document at the reference point, is positioned at the bottom of that page with CSS variables set by
   node decorations, and numbered per page or continuously.
4. The pass repeats until a measurement confirms that nothing needs to move.

Because layout is expressed purely as decorations, the saved document contains no layout artefacts, undo
history is unaffected, and **PDF export uses the same code**: the note is rendered in a hidden window with
no gaps between pages and printed with `@page` set to the paper size. What is exported is what was on
screen, as real text with embedded fonts.

### Arabic and English fonts

`fonts/fonts.ts` registers each Arabic font under an alias restricted to the Arabic Unicode ranges
(`unicode-range`) and puts that alias first in the font stack. The browser therefore takes Arabic glyphs
from the Arabic font and everything else from the English font, which makes the two independently
selectable. The alias also carries a `size-adjust`, which is how the note's "Arabic size" setting works.
All of a note's appearance — fonts, sizes, heading and component styles — is passed to CSS as custom
properties (`noteStyle.ts`), so changing a setting restyles the note without touching its content.

## Handwriting (`features/ink`)

Ink elements (strokes, shapes, text notes, PDF text markup) are plain data in page coordinates.
`InkLayer` draws one page as SVG and handles pointer input for every tool; `controller.ts` holds the tool
state, selection and an undo history of whole-document snapshots (pages that did not change are shared
between snapshots). The same layer is used over note pages and over PDF pages.

## PDF reader (`features/pdf`)

- Pages are virtualised: only pages near the viewport have a canvas, a text layer and an ink layer.
- The text layer is laid out once per page and scales with a CSS variable, so zooming re-renders only the
  bitmap. Search results are painted with the CSS Custom Highlight API.
- `exportAnnotated.ts` draws the annotations onto a copy of the original with pdf-lib, mapping reader
  coordinates back to PDF space (including rotated pages).
- `indexer.ts` extracts text from books that have not been opened yet, so search covers the whole library.

## Workspace, search, links

- The workspace is Dockview: every open document is a panel; the serialised layout is saved in
  `workspace.json` and restored on launch.
- Search (`src/main/search.ts`) scans names and the plain-text sidecars using the normalisation rules in
  `src/shared/text.ts`, which are shared with find-in-note and the PDF reader.
- Internal links are `athar://open/<id>?page=…&quote=…` on ordinary link marks.

## Testing

- `tests/unit` — Vitest tests for the shared logic (search normalisation, references, defaults, Markdown).
- `tests/e2e` — scripts that launch the built application with Playwright against a throw-away data folder
  and exercise real workflows: the welcome flow, editing with Arabic, pagination and footnotes over many
  pages, exports, PDF reading and annotation, split view, search, links, trash, themes, backup and restore,
  templates, a 30-page document, and persistence across restarts. `07-installed.mjs` runs against an
  installed copy.

## Interface languages (`i18n`)

`t('English text')` looks the text up in the current language. `scripts/i18n-extract.mjs` collects every such
string, in the window and in the main process (`src/main/i18n.ts`), into `keys.ts`; each file in `locales/` is a list in exactly that order, where an empty entry keeps the
English. New strings are appended, so every locale needs an entry added at the end (a unit test checks this).
Notes are never translated or mirrored. The methodology statement is defined once in `shared/defaults.ts`
and translated like any other string.

## Version history

`library.ts` snapshots a note into `history/<id>/` every few minutes while it is edited and thins out old
versions. Restoring one keeps the current version in the history.

## Extending Athar

- **A new note component**: add a node in `extensions/`, register it in `extensions/index.ts`, style it in
  `styles/editor.css`, and add cases to the Markdown and Word exporters.
- **A new setting**: add it to `Settings` and `defaultSettings()`; older settings files pick up the default
  automatically.
- **A new main-process capability**: add the method to `AtharApi` and `API_METHODS` in `src/shared/ipc.ts`
  and implement it in `src/main/ipc.ts`. TypeScript reports anything left unimplemented.
