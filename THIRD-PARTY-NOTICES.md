# Third-party notices

Athar includes the following third-party fonts and software. The full licence
texts are inside the installed application, in `resources/licenses`: one file for
each font, and `LIBRARIES.txt` for every library, including those used by the ones
below. `scripts/collect-licenses.mjs` collects them each time Athar is packaged.

## Fonts

All bundled fonts are distributed under the **SIL Open Font License 1.1**, which
permits bundling and redistribution with software. They are packaged through
the [Fontsource](https://fontsource.org) project.

| Font | Used for | Copyright |
| --- | --- | --- |
| Poppins | Interface and default English text | The Poppins Project Authors (Indian Type Foundry) |
| Inter | Fallback for transliteration letters; English option | The Inter Project Authors |
| Carlito | English option (metric-compatible with Calibri) | The Carlito Project Authors (tyPoland Lukasz Dziedzic) |
| Noto Serif | English option | The Noto Project Authors |
| EB Garamond | English option | The EB Garamond Project Authors |
| Lora | English option | The Lora Project Authors (Cyreal) |
| Amiri, Amiri Quran | Default Arabic text; Qur'an quotations | The Amiri Project Authors (Khaled Hosny) |
| Scheherazade New | Arabic option | SIL International |
| Noto Naskh Arabic | Arabic option and interface Arabic | The Noto Project Authors |
| Noto Kufi Arabic | Arabic option | The Noto Project Authors |

## Software

| Library | Licence |
| --- | --- |
| Electron | MIT |
| React, React DOM | MIT |
| Tiptap, ProseMirror | MIT |
| PDF.js (`pdfjs-dist`) | Apache-2.0 |
| pdf-lib | MIT |
| perfect-freehand | MIT |
| Dockview | MIT |
| docx | MIT |
| Lucide icons | ISC |
| Zustand | MIT |
| yazl, yauzl | MIT |

Two parts come with licences of their own beside them:

- **Electron** contains Chromium and other software, including FFmpeg (LGPL). Their licences are in
  `LICENSES.chromium.html`: in the folder Athar is installed in, or on a Mac inside the app, in `Contents/Resources`.
- **PDF.js** uses the Liberation and Foxit fonts to show PDF files that do not include their own, and Adobe's
  character maps. Their licences are in `resources/pdfjs`.

Calibri, Arial, Times New Roman and the other fonts of Windows and macOS are not included in Athar; it uses the ones
already on the computer.

The Athar name, logo and application source code are © the Athar author.
