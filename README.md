<p align="center">
  <img src="build/icon.png" width="112" alt="Athar logo" />
</p>

<h1 align="center">Athar</h1>

<p align="center">
  A study and note-taking workspace for students of Islamic knowledge.<br />
  Windows and macOS · fully offline · everything stored on your own computer
</p>

---

Athar brings note-taking, PDF reading and annotation, handwriting, and Islamic study tools into one
workspace. Organise your own folders, read a book on one side while writing notes on the other, and
produce clean, paginated notes in Arabic and English.

> **Methodology.** Our Islamic methodology is to follow the Qur'an and Sunnah upon the understanding of the Salaf.

<p align="center">
  <img src="docs/screenshots/note-editor.png" width="860" alt="The Athar note editor with Arabic and English text, a Qur'an quotation and a ḥadīth quotation" />
</p>

## Features

**Library**
- Folders nested however you like, holding notes and PDF books together. No imposed structure.
- Create, rename, move (drag and drop or *Move to…*), duplicate, favourite, sort (name, created, modified).
- Trash with restore for folders, notes and PDFs.

**Paginated note editor**
- A toolbar in the style of Google Docs, with the document actions in one **File** menu and everything that
  can be added under **+ Insert**.
- Real pages in the Google Docs paper sizes (Letter by default, portrait or landscape) with margins set by
  dragging the ruler or in *File → Page setup*, and blank, lined,
  dotted or grid paper. Pages are white in both interface themes unless you give a note a page colour.
- Text flows from page to page as you type; long paragraphs split between lines, headings stay with the
  text that follows, and manual page breaks are supported. Pages can be added, moved and deleted.
- Fonts, sizes, bold / italic / underline / strikethrough, text colour, highlighting, alignment, bulleted and
  numbered lists with nesting, line and paragraph spacing, horizontal lines, images, tables and borderless
  column layouts, shaded boxes, undo / redo, find in note.
- Headers and footers (with a different first page), page numbers, comments, checklists, an outline, a table
  of contents, find and replace, word count, special characters, version history, document languages with
  spelling suggestions, printing, and *Make a copy* for notes and folders.
- **Footnotes at the bottom of the page** that follow their reference as text reflows, numbered per page
  or continuously.

**Looks and languages**
- Three looks (Classic, Ripple and Galaxy), light and dark, with a choice of colours or any colour of your own.
- The interface is available in ten languages: English, Arabic, Urdu, Persian, French, German, Turkish, Indonesian,
  Malay and Bengali.

**Arabic and English**
- Right-to-left and left-to-right text, mixed freely in one paragraph. A paragraph that starts with Arabic
  flows right-to-left automatically; direction can also be set by hand.
- Arabic and English fonts are chosen independently, with an adjustable Arabic size relative to English.
  Calibri for both on Windows; Carlito and Noto Naskh Arabic on macOS. *More fonts* offers the fonts
  installed on the computer.
- Correct shaping, ligatures and ḥarakāt on screen, after reopening, and in exported PDFs.
- Transliteration letters (ḥ ṣ ḍ ṭ ẓ ʿ ā ī ū) are supported everywhere, including search.

**Islamic study components**
- Qur'an quotation (Arabic, translation, sūrah and āyah reference), ḥadīth quotation (Arabic, translation,
  collection, number, grading) and scholar quotation (Arabic, translation, scholar, honorific, source).
- Each is ordinary editable text after insertion, with per-note styling (font, size, colour, alignment,
  frame, spacing) and a per-block frame override.
- **Honorific quick-insert**: رحمه الله, حفظه الله, صلى الله عليه وسلم, عليه السلام and more, from toolbar
  buttons, a menu, or shortcuts (`Alt+1` … `Alt+4`). It works in notes and in any text field, never replaces
  surrounding text, and the list is fully customisable.

**Handwriting and drawing**
- Pen (pressure-sensitive with a stylus), pencil, highlighter, eraser, lines, arrows, rectangles, ellipses.
- Select, move, resize and delete; colour, thickness and opacity; separate undo / redo for drawing.
- Works with mouse, stylus and touch, on top of typed text, and is included in PDF export.

**PDF reader**
- Thumbnails, table of contents, page navigation, zoom, fit width / fit page, full-screen reading.
- Text selection and copy, search inside the book, bookmarks, remembers the last page read.
- Annotations: highlight, underline, strikethrough, freehand, shapes, arrows and text notes.
- The imported file is never modified. *Export annotated copy* writes a separate PDF.

**Workspace**
- Tabs, side-by-side and stacked panes, resizable, drag tabs between panes. The layout is restored on launch.

**Search and links**
- Search across folder names, note titles, note text, PDF names and PDF text, with results showing their
  folder and jumping to the matching place. Diacritics are ignored (`hadith` finds `ḥadīth`; unvocalised
  Arabic finds vocalised Arabic).
- Links between notes, to PDFs, to a PDF page, or to a selected passage. Links use permanent ids, so they
  survive renames, moves and restarts.

**Templates, export, backup**
- Built-in templates (lesson notes, book study, tafsīr, ḥadīth study) plus your own.
- Export notes to **PDF**, **Word (.docx)** and **Markdown**.
- Automatic saving, crash-safe writes, one-click backups, restore, and automatic scheduled backups.

**Interface**
- Black or white theme with a consistent light-blue accent. Poppins for the interface.
- Available in English, Arabic, Urdu, French, German, Turkish, Indonesian, Malay, Bengali and Persian
  (translations are drafts).
- A short welcome on first launch; settings for themes, defaults, honorifics, shortcuts and backups.

| A book and a note side by side | White theme |
| --- | --- |
| ![Side by side](docs/screenshots/side-by-side.png) | ![White theme](docs/screenshots/white-theme.png) |

## Install (Windows)

1. Download **`Athar-Setup-<version>.exe`** from the repository's
   [Releases](../../releases) page.
2. Run it. Choose the installation folder if you wish, and whether to create a desktop shortcut.
3. Start Athar from the Start Menu or the desktop shortcut.

No other software is needed. The installer is not code-signed, so Windows SmartScreen may show a warning the
first time: choose **More info → Run anyway**.

Athar can be removed from *Settings → Apps → Installed apps*. **Uninstalling or updating never deletes your
library**, which lives separately in `%APPDATA%\Athar\Library`.

## Install (macOS)

1. Download the `.dmg` from [Releases](../../releases): **`arm64`** for Apple Silicon (M1 and later), **`x64`**
   for Intel Macs.
2. Open it and drag Athar to Applications.
3. The app has no Apple Developer ID, so macOS blocks it the first time. Open it once, then choose **Open
   Anyway** in *System Settings → Privacy & Security*. (On macOS 14 and earlier: right-click Athar → **Open**.)

The library is in `~/Library/Application Support/Athar/Library`. Use ⌘ wherever this page says `Ctrl`.

## Using Athar

| To… | Do this |
| --- | --- |
| Create a note / folder / import PDFs | Buttons at the top of the library, or `Ctrl+N` / `Ctrl+Shift+N` / `Ctrl+O` |
| Start from a template | `Ctrl+Shift+T` |
| View two documents side by side | Drag a tab to the edge of the workspace, or use the split buttons at the top right of a pane |
| Insert a Qur'an / ḥadīth / scholar quotation | Toolbar buttons, or `Ctrl+Alt+Q` / `Ctrl+Alt+H` / `Ctrl+Alt+S` for an empty block |
| Insert a footnote | `Ctrl+Alt+F` (the same keys return to the text) |
| Insert an honorific | Toolbar buttons, the ﷺ menu, or `Alt+1` … `Alt+4` |
| Write or draw by hand | **Draw** in a note, **Annotate** in a PDF (`Ctrl+D`) |
| Page size and margins | Drag the ruler, or *File → Page setup* |
| Fonts, heading and component styles | *File → Document styles* |
| Link to a PDF page or passage | In the PDF: *Copy link* (toolbar, or the menu that appears on selected text), then paste into a note. `Ctrl+click` follows a link |
| Search everything | The box in the title bar, or `Ctrl+Shift+F` |
| Download as PDF, Word or Markdown, or print | **File** in the note toolbar; *Export annotated copy* in the PDF toolbar |
| Back up or restore | Settings → Backup & data |

All shortcuts are listed, and the application-level ones can be changed, in Settings → Keyboard shortcuts.

## Technology

| Area | Choice | Why |
| --- | --- | --- |
| Desktop shell | **Electron** | Chromium gives first-class Arabic shaping, bidirectional text and font fallback, a mature PDF engine, pointer events for stylus input, and print-to-PDF with embedded fonts |
| Language / UI | **TypeScript**, **React**, Zustand | Typed end to end, including the bridge between processes |
| Build | **electron-vite**, **electron-builder** (NSIS) | Fast builds and a standard Windows installer |
| Rich text | **Tiptap / ProseMirror** | A structured document model that custom nodes (footnotes, quotation blocks) and layout plugins can extend |
| Pagination | Custom ProseMirror plugin | Word-processor style page flow with per-page footnotes |
| PDF reading | **PDF.js** | Rendering, text layer, search |
| PDF writing | Chromium print-to-PDF (notes), **pdf-lib** (annotated copies) | Notes export as real text with embedded fonts; originals are never modified |
| Handwriting | SVG + **perfect-freehand** | Resolution-independent strokes that export as vectors |
| Workspace | **Dockview** | Tabs, splits and drag-and-drop between panes, with a serialisable layout |
| Word export | **docx** | Real paragraphs, bidirectional runs and footnotes |
| Storage | Plain JSON files with atomic writes | Transparent, easy to back up, no native database to break across updates |

More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Build from source

Requirements: Windows 10/11 (64-bit), [Node.js](https://nodejs.org) 22 or newer, Git.

```bash
git clone https://github.com/sanjayvasanthan/athar.git
cd athar
npm install
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Run Athar in development mode with hot reload |
| `npm run build` | Compile the app into `out/` |
| `npm run typecheck` | Type-check all three processes |
| `npm test` | Unit tests |
| `npm run test:e2e` | Build, then drive the real app through the end-to-end checks |
| `npm run icons` | Regenerate the icon set from `build/logo.svg` |
| `npm run dist` | **Build the Windows installer** → `release/Athar-Setup-<version>.exe` |
| `npm run dist:mac` | Build the macOS installers (on a Mac; GitHub does this when a release is published) |
| `npm run i18n:extract` | Update the list of interface strings |

Notes:
- Keep the project in a short path (for example `C:\Projects\athar`) unless Windows long paths are enabled.
- The first build downloads the Electron runtime and the NSIS tools, so it needs an internet connection.
  If Electron's binary was not downloaded during `npm install`, run `node node_modules/electron/install.js`.
- To release a new version, change `version` in `package.json` and run `npm run dist`.
- Set `ATHAR_DATA_DIR` to a folder to run against a separate, throw-away library (the tests do this).

## Project structure

```
build/                    Logo, icons, installer script
docs/                     Architecture notes
scripts/                  Icon generation, licence collection
src/
  shared/                 Data model, defaults, IPC contract, search text rules (used by every process)
  main/                   Main process
    storage/              Atomic file writes, library index, settings, templates, schema migrations
    search.ts             Library-wide search
    backup.ts             Backup, restore, scheduled backups
    exporter.ts           PDF export (hidden print window) and file saving
    pdfProtocol.ts        Serves imported PDFs to the reader with range requests
    windows.ts, ipc.ts    Window lifecycle and the IPC handlers
  preload/                The typed bridge exposed to the interface
  renderer/src/
    components/           Logo and UI primitives (dialogs, menus, popovers, toasts)
    state/                Stores: settings, library, workspace, UI
    fonts/                Bundled fonts and Arabic/English font pairing
    styles/               Theme tokens and stylesheets
    features/
      library/            Sidebar tree, search results, move and trash dialogs
      workspace/          Tabs and split panes
      editor/             Note editor, toolbar, document setup, page operations
        extensions/       Pagination, footnotes, Islamic components, formatting, find
      islamic/            Sūrah and ḥadīth data, references, honorific insertion
      ink/                Handwriting and drawing engine (shared by notes and PDFs)
      pdf/                Reader, page rendering, annotation export, background indexing
      links/              Internal links
      export/             Word and Markdown export, print view
      templates/          Template picker and management
      settings/           Settings dialog
      onboarding/         First-launch welcome
tests/
  unit/                   Unit tests (Vitest)
  e2e/                    End-to-end checks that drive the real application
  tools/render-pdf/       Helper that renders a PDF to images for inspecting exports
```

## Where your data lives

```
%APPDATA%\Athar\Library\
  index.json            folders and document list
  history\<id>\         earlier versions of a note
  settings.json         preferences
  notes\<id>.json       a note: content, page setup, handwriting   (+ .bak previous version)
  pdfs\<id>.pdf         an imported book, exactly as imported
  pdfs\<id>.state.json  its annotations, bookmarks and reading position
  templates\            your templates
```

Backups are single `.atharbackup` files (zip archives of this folder), saved to `Documents\Athar Backups`
by default.

## Known limitations

- **The installers are not code-signed.** The macOS version is built automatically and has not been tested on
  a real Mac.
- **Interface translations are drafts** and have not been checked by fluent speakers, including the methodology
  statement, which is shown in the interface language.
- **Poppins** does not contain the letters ḥ ṣ ḍ ṭ ẓ ʿ ʾ. They are drawn automatically from Inter, which is
  very close but not identical. Choose Inter, Carlito, Noto Serif or EB Garamond as the English font for
  perfectly uniform transliteration.
- **Pagination**: a table row and a single footnote are never split across pages; quotation blocks and
  shaded boxes move to the next page whole unless they are nearly a page tall.
- **Handwriting belongs to a page**, not to a piece of text: if typing above it pushes text to another page,
  the ink stays where it was drawn. Drawing and typing have separate undo histories.
- **Word export** contains text, formatting, footnotes, tables and images but not handwriting, and Word
  re-flows pages itself. Fonts are referenced by name, not embedded. Use PDF export for an exact copy.
- **Scanned PDFs** without a text layer cannot be searched or text-selected (there is no OCR); they can still
  be read and annotated by hand. Password-protected PDFs are not supported.
- Text notes on rotated PDF pages are exported unrotated. A link to a passage highlights the first place on
  the page where that text occurs.
- Stylus pressure and touch input use standard pointer events but were developed with a mouse; they have
  not been verified on pen or touch hardware.
- One window; no sync between computers (move a library with backup and restore).
- The editor's built-in formatting shortcuts are fixed; application commands and honorific shortcuts are
  customisable.

## Licence

The Athar application, name and logo are © the author; all rights reserved. Bundled fonts and libraries are
listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), and their licence texts are inside the installed app.
