# Changelog

## 1.5.0

### New
- Six more interface colours: lavender, green, black and white, beige and red, each in light and dark, plus
  **Custom**: pick any colour on a colour wheel, with a brightness slider and a colour code, and the whole
  interface and the logo follow it. Black and white turns white on the dark theme; in red, warnings turn orange
  so they still stand out. Anyone who had chosen cherry blossom keeps a matching custom pink.
- Three looks to choose from in the introduction and in Settings:
  - **Classic**: the look so far, with clean, defined edges.
  - **Ripple**: no lines. Surfaces blend into one another, whatever is chosen or raised glows softly, soft rings
    spread slowly and continuously across the background, and a click sends a faint ripple out from where it
    landed.
  - **Galaxy**: the window sits among the stars. The library, the title bar and the space around the pages
    blend into one deep sky. Behind the
    introduction and the Welcome screen, stars twinkle and drift past a faint band of light, with now and then a
    shooting star. A click sends out a faint ripple of tiny stars.

  Note and PDF pages stay crisp and still in every look.
- Page colour: a new button on the note's toolbar (and in File → Page setup) gives the note's pages a paper
  colour. It is saved with the note and carries into PDF and Word exports, and printing. On a dark page colour
  the text cursor turns white, so you can still see where you clicked.
- Link to a heading: Insert → Link has a new "A heading" choice listing the headings of this note or any other
  note. Ctrl+click the link to jump straight to the heading.
- Double-click the edge of the library to bring it smoothly back to its original width.
- While something is dragged in the library, a faint line of light shows where it will land, like the library's own
  edge, instead of a bright line with a dot.
- With Athar in Arabic, Urdu, Persian or Bengali, the font menu shows a few words in that script beside each
  font's name, written in the font, so you can see how it looks in your language.

### Improved
- The ruler's margin and indent markers work as in Google Docs: while dragging, a guide line runs down the page
  and a label shows the exact measurement; they move in steps of an eighth of an inch, indents cannot cross each
  other, and Escape cancels the drag.
- Changes to the margins, the page colour and Page setup can be undone and redone with Ctrl+Z and Ctrl+Y (and
  the toolbar buttons), in order with the typing around them.
- Notes and PDF books ease in when opened instead of appearing all at once, and a gentle "Loading" shows only
  if opening takes a while. Closing a tab, a dialog or a message fades it away instead of cutting it off, and
  the contents of a folder slide in when it opens.
- Nothing vanishes or jumps any more:
  - Menus, right-click menus and colour pickers lift away as they close.
  - The Outline, Comments, Find, header and footer options and block panels go the way they came.
  - The PDF's thumbnails, bookmarks and contents slide in and out.
  - The link, table and picture tools unfold under the toolbar and fold away, so the page moves smoothly.
  - Switching to the drawing tools and back swaps the rows smoothly.
  - Closing a folder folds its contents away, and deleted items fold out of the library. Renaming and the
    favourite star ease in and out.
  - A new page colour fades in, and zooming a note or a book eases into place.
  - Choosing a heading in the Outline, a comment, or the next match in Find glides there instead of jumping.
- The logo floats with a small, gentle drift from side to side as well as up and down.
- The library has no edge any more: one background runs behind the whole window and the library fades into it,
  in every look, leaving only the faintest line of light. The edge glows softly when the pointer is over it.
- Animations run at the full refresh rate of the screen the window is on, whatever it is. On Windows, a fast screen
  beside a 60 Hz main one used to be held to 60.
- The backgrounds are drawn by the graphics card at the screen's full resolution: Ripple's is no longer drawn at
  half size, and the library's fade no longer shows faint stripes.
- Closing a note or a book also clears it as the chosen file in the library; if another is open, that one is
  chosen instead.
- The library has small touches of its own in each look. In Classic, a light sheen passes across a row under
  the pointer and the chosen row's bar grows in. In Ripple, a soft glow swells from a row and the chosen row
  breathes gently. In Galaxy, faint stars twinkle behind it and the chosen row carries a small twinkling star.
- When the last tab closes, the Welcome screen's background is uncovered in place instead of starting lower
  down and jumping up.
- Scholar quotations have no frame by default. A scholar side bar kept from an older version as the default
  for new notes is changed to no frame, once. Notes you have already written keep their style.
- The introduction is simpler: it no longer says notes are written in Arabic and English, and the row of
  feature tags under the welcome is gone.
- The methodology statement is now shown in the interface language, in the introduction and in Settings →
  About.
- The installed app now includes the licence text of every library it uses, not only the main ones.
- Page breaks are no longer labelled, as in Google Docs: the page simply ends. The mark shows only when the
  break is selected.
- Long notes are quicker to open and to type in, and searching a large library is much quicker.
- The library can be used from the keyboard: arrows to move, open and close folders, Enter to open, F2 to rename,
  Delete for the Trash. The arrow keys also move through search results and menus.
- Everything is now shown in the interface language, including file dialogs, error messages, dates and numbers. In
  Arabic, Urdu and Persian, menus inside menus open to the left and folders are indented from the right.

### Fixed
- **Keeping your work safe**
  - If a note or a book's annotations cannot be saved, Athar keeps trying, and asks before a tab or the window is
    closed instead of losing the changes.
  - If the list of the library is damaged, it is rebuilt from the notes and books on disk instead of appearing empty.
  - If the window stops working it is opened again, and a problem at start is explained instead of loading forever.
  - The weekly automatic backup ran at every start, which pushed out older backups.
  - One file that is not a PDF no longer spoils an import; the others come in and the bad one is named.
- **Books**
  - Books with pages of different widths no longer crash or keep changing size with Fit width.
  - Highlights can be undone with Ctrl+Z without turning on Annotate, and one that runs over two pages is undone at once.
  - Making an annotated copy of a protected book explains why it cannot be done.
- **Notes**
  - Undo after deleting, adding or moving a page brings back the handwriting on it as well as the text.
  - Screenshots and copied pictures can be pasted, and picture files dropped on the page.
  - Word copies start each numbered list afresh and keep its numbering style and first number.
  - Markdown copies no longer turn a line such as “1998.” or “# word” into a list or a heading.
  - A hand resting on the screen no longer disturbs a pen stroke.
  - Escape closes the special characters after one is chosen.
- **Tabs and library**
  - Pressing Ctrl+W twice quickly closes two tabs, and opening a note again while its tab is closing keeps it.
  - The split buttons work on the pane they are in, and shortcuts no longer act behind an open dialog.
  - Notes made from a template and restored versions are found by search straight away.
  - A new folder can be named while searching, and choosing a folder in the search results shows it in the library.
  - The blue frame that sometimes appeared around the library is gone.
  - In Ripple, choosing another note no longer makes the name of the one before it jump.

## 1.4.0

### New
- Arrange the library by dragging. Notes, books and folders can be put in any order, inside any folder: drop an
  item above or below another to place it there, or on the middle of a folder to put it inside (a folder held
  under the pointer opens). The order is kept. The sort menu is gone; a library from an earlier version opens
  in the order it was last sorted, and new items are added at the end of their folder.
- Three new templates for studying any book, laid out like students' dawrah notes:
  - **Explanation notes**: a contents page with the Basmalah and the details of the lessons, then chapters with
    the author's words in a lined grey box, a summary, and topics where the teacher's words are blue, comments
    from others green (with footnotes), and the Qur'an, ḥadīth and scholars' sayings in their own blocks.
  - **Verse-by-verse notes**: for a poem or short text, each group of verses in a lined box with the Arabic
    above its numbered translation, the explanation of each term, a table to compare terms, and the full text.
  - **Review sheet**: a table of terms under grey section bars, three points side by side with their proofs,
    points to memorise and questions to test yourself.
- A shaded box can have a line above and below it (Lines above and below, beside the box colours).
- A second eraser that works like a real one: it rubs out only the part of a line, shape or highlight that it
  passes over and leaves the rest. The first eraser, now called the stroke eraser, still removes a whole mark at
  once and shows a dashed circle.
- Links in PDF books work: web addresses open in the browser, and links to another page of the book go there.

### Improved
- Smooth dragging everywhere: a small card with the item's name follows the pointer, a glowing marker glides to
  the gap it will land in, and the rows slide to their new places. Tabs dragged between panes, the drop cursor
  inside a note and pane dividers glow and glide too.
- More motion: folder arrows turn, Settings pages and dialog tabs ease in, the outline and comments panels slide
  in, find bars drop in, PDF pages fade in as they are drawn, search results and templates arrive one after
  another, and changing the theme or colour cross-fades the window.
- A PDF book opens at 136 % the first time, then keeps the zoom it was left at.
- Arabic in PDF books (for example notes exported from Google Docs) can be selected and copied in the right
  order, with its vowels, and is found by search. Books already in the library are indexed again when opened.

### Fixed
- In Settings, “Keyboard shortcuts” was squeezed onto two cramped lines when chosen.
- In the introduction, parts of the Dark and Pink cards sometimes could not be clicked, because Windows treated
  them as the title bar.
- Selecting text in a PDF no longer jumps around or covers more than the pointer went over, and Arabic is
  highlighted where it is on the page.
- Right-clicking selected text in a PDF showed the highlight bar on top of the Copy menu.

## 1.3.0

### New
- Choose the interface colour: blue, as before, or pink. Pink recolours the whole interface, the logo included.
  The introduction now asks for a light or dark interface, then for the colour; both can be changed any time in
  Settings ▸ Appearance. The colours inside your notes never change with it.

### Improved
- A bluer, livelier interface: tinted panels, a light that runs round the box you are typing in, primary buttons
  with moving blue, and buttons that turn blue and lift when you point at them.
- A flush window: the title bar, the library and the tab bar are one colour, with no dividing lines. In the dark
  theme the ruler blends in instead of being a white strip.
- The chosen file, the chosen settings and the dialogs carry a soft L-shaped shadow at the bottom-left instead of
  a bar or a line. Dragging onto the library no longer lights up the whole panel.
- Smooth motion throughout: the library slides open and closed, the Qur’an and ḥadīth tools and the ruler slide
  away (also while you edit a page’s header or footer), menus and dialogs ease in, switching tabs crossfades, a
  document moved to a new pane fades in, and the introduction slides between its steps.
- Dragging a tab along the tab bar slides the other tabs aside, as in VS Code; split previews only appear over a
  document, never over the tab bar or the pane a lone tab comes from.
- Motion stops when Windows or macOS is set to reduce animations.

## 1.2.0

### Fixed
- Changing the font or size of words in a Qur’an, ḥadīth or scholar quotation, a shaded box, a list or a table
  removed their colour (a ḥadīth translation turned green again) and the new font did not apply.
- After triple-clicking a line that was already selected, the next toolbar change (a font, for example) applied
  to one word only.
- A ḥadīth inserted with the ḥadīth button had much wider line spacing than the same text pasted into the note.
  Quotations now use the note’s own line spacing; only fonts whose vowel marks would touch the next line get
  more room (Amiri, Amiri Quran, Scheherazade New, Noto Kufi Arabic, Noto Naskh Arabic and Tahoma — Calibri,
  Arial, Times New Roman, Segoe UI and Courier New fit in ordinary spacing).
- Arabic copied from Google Docs lost the shadda and small alif over the name of Allah (الله): fonts there draw
  them by themselves. Pasted text now has them written in, so they show in every font.

### Improved
- Qur’an, ḥadīth and scholar quotations are written in the font chosen in the toolbar, and the dialog shows the
  Arabic in that font while you type or paste it. Qur’an quotations no longer default to Amiri Quran, and ḥadīth
  translations are no longer green: blocks follow the note’s own fonts and colours.
- The options for a quotation (Edit details, Frame, Style all, Delete) and for a shaded box are the same buttons as
  before, in a strip down the right-hand side instead of a bar above the page.
- Scholar quotations are just the Arabic and the translation, with an optional source: write the scholar's name in
  the text itself (“Shaykh Ibn ʿUthaymīn said: …”). They no longer have a blue side line or italics.
- A blank line separates the Arabic of a Qur’an, ḥadīth or scholar quotation from its translation.
- Shaded boxes can be any colour, as well as the ready-made ones.
- The left-to-right and right-to-left buttons are on the toolbar instead of the ⋮ menu.
- Click the left or right half of a horizontal line to put the caret before or after it, as in Google Docs: type
  or press Enter to add a line there, or Backspace after it to delete it. Double-click a line to select it.

## 1.1.1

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
