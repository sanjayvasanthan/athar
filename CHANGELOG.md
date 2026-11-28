# Changelog

## 1.1.1 (not released yet)

### Fixed
- A horizontal line could hardly be clicked and was never shown as selected; it now highlights like Google Docs
  and can be selected, copied and deleted. Headers and footers can contain a line too.
- A taller header on the first page (Different first page) no longer sets the top margin of every page: the
  first page makes room for its own header and the following pages keep theirs.
- Double-clicking a header or footer blanked the whole window.
- Pages after the first could be invisible (text on the dark background) when more than one note was open,
  for example an older note restored next to another one.
- A footnote switched to the note's default font instead of the font chosen; text typed after leaving a
  footnote went into the footnote.
- Clicking an honorific button with two notes side by side could put it in the other note.
- New tables had their empty rows pushed to the right.
- After clicking a tab, typing and shortcuts did not reach the document until you clicked inside it.
- Page setup cut off the Bottom and Right margin boxes.
- The header and footer options were tiny when zoomed out, and could run off the page.
- The toolbar wrapped onto two lines in narrow windows or in German and other longer languages; like Google
  Docs it now stays on one line and moves what does not fit into the ⋮ menu. The status bar no longer wraps.

### Improved
- The built-in templates are now Blank note and Lesson notes (Book study, Qur’an tafsīr notes and Ḥadīth study
  were removed). Lesson notes has a title block (Book Title · Taught by Ustadh/Shaykh · Lecture Videos | PDF) and a
  line in a header on the first page only, over a blank page, with page numbers at the bottom right. Built-in templates are always in Calibri
  (Carlito on a Mac). Notes already made from templates are not affected.
- New notes start as a blank page, like Google Docs: no page numbers until you add them with
  Insert ▸ Page numbers (or by double-clicking the footer). Existing notes keep theirs.
- The fourth honorific button (Alt+4) is now سبحانه وتعالى (Subḥānahu wa taʿālā) instead of عليه السلام, which
  stays in the honorifics menu. Libraries that still had the original buttons switch over; rearranged ones are kept.
- White is now the default interface theme (offered first on the welcome screen and in Settings). A theme
  already chosen is kept.
- If part of the interface ever fails, that part shows a message with Try again instead of the whole window
  going blank.

## 1.1.0

### New
- Google Docs–style toolbar with a **File** menu (new, open, make a copy, rename, move, trash, version history,
  download, save as template, details, language, page setup, print) and a **+ Insert** menu.
- Ruler with draggable margins and indents. Google Docs page sizes, Letter with 1-inch margins by default.
- Headers and footers, comments, checklists, outline, table of contents, find and replace, word count, special
  characters, version history, printing, and a right-click menu with spelling suggestions.
- Tables as in Docs: insert and delete rows and columns, merge, borders, colours, alignment, sorting.
- **Make a copy** for notes and whole folders.
- Calibri (Windows default for English and Arabic), Carlito and Noto Naskh Arabic (macOS defaults), and *More
  fonts* for any font installed on the computer.
- Drawing cursor styles and sizes; a dot by default.
- Document languages, and an interface in ten languages (draft translations).
- macOS version.

### Fixed
- PDF download contained only the first page.
- Pages after the first were invisible when a note was reopened or after a download.
- A backup could fail, or hang without a message, if something was saved while it was being written.
- After using Find, clicking back where you were typing could leave the match selected, so typing replaced it.
- Very quick key presses (End, then Enter) could delete selected text.
- Keys could reach the note behind an open dialog.
- Tables inserted in a list were indented.
- Honorifics follow the font around them, and the name of Allah is written with its marks (اللّٰه).
- The second honorifics menu, in the title bar, is gone.
- Panes resize smoothly; menus close when you switch windows; the spelling setting applies immediately.

Notes written in 1.0 are kept as they are, including the text of their honorifics.

## 1.0.0

First release.
