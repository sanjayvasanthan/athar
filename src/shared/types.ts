/**
 * Types shared by the main process, the preload bridge and the renderer.
 * Everything that is persisted to disk is described here.
 */

// ───────────────────────── Library ─────────────────────────

export type ItemKind = 'folder' | 'note' | 'pdf'

export interface LibraryItem {
  id: string
  kind: ItemKind
  name: string
  /** null = top level of the library */
  parentId: string | null
  createdAt: number
  updatedAt: number
  pinned: boolean
  /** Timestamp when moved to the trash, or null when live. */
  deletedAt: number | null
  /** Place among the items in the same folder, as arranged by dragging (lower comes first). */
  order?: number
  /** PDF only */
  pageCount?: number
  sizeBytes?: number
}

/** What came of importing PDF files: those added, and those that could not be. */
export interface ImportResult {
  items: LibraryItem[]
  failed: { name: string; reason: string }[]
}

/** How versions before 1.4 sorted the library; only read once, to keep an older library in the order it was shown. */
export type SortKey = 'name' | 'createdAt' | 'updatedAt'
export interface SortOrder {
  key: SortKey
  dir: 'asc' | 'desc'
}

// ───────────────────────── Page setup ─────────────────────────

/** The page sizes offered by Google Docs, plus custom dimensions. */
export type PageSizeName = 'Letter' | 'Tabloid' | 'Legal' | 'Statement' | 'Executive' | 'Folio' | 'A3' | 'A4' | 'A5' | 'B4' | 'B5' | 'Custom'
export type PageOrientation = 'portrait' | 'landscape'
export type PageStyle = 'blank' | 'lined' | 'dotted' | 'grid'

export interface PageSetup {
  size: PageSizeName
  /** Portrait dimensions in millimetres (orientation is applied on top). */
  widthMm: number
  heightMm: number
  orientation: PageOrientation
  margins: { top: number; right: number; bottom: number; left: number }
  style: PageStyle
  /** The paper colour (#rrggbb). Missing means white. */
  color?: string
}

// ───────────────────────── Note formatting ─────────────────────────

export interface Typography {
  enFont: string
  arFont: string
  fontSizePt: number
  /** Arabic glyph scale relative to the Latin size (1 = same size). */
  arScale: number
  lineHeight: number
  paragraphSpacingPt: number
  /** Honorific size relative to surrounding text. */
  honorificScale: number
  /** Empty string = honorifics use the surrounding text's font; otherwise a fixed font. */
  honorificFont: string
}

export interface HeadingStyle {
  sizePt: number
  bold: boolean
  italic: boolean
  underline: boolean
  color: string
  align: 'start' | 'center' | 'end'
}

export type ComponentKind = 'quran' | 'hadith' | 'scholar'
export type ComponentFrame = 'plain' | 'bar' | 'box'

export interface ComponentStyle {
  /** Empty string = use the note's Arabic font. */
  arabicFont: string
  arabicSizePt: number
  arabicColor: string
  arabicAlign: 'start' | 'center' | 'justify'
  translationColor: string
  translationItalic: boolean
  referenceColor: string
  referenceItalic: boolean
  /** Show the reference on the same line as the translation, as in running notes. */
  referenceInline: boolean
  frame: ComponentFrame
  accentColor: string
  background: string
  spacingPt: number
}

export interface NoteFormat {
  typography: Typography
  /** Index 0 = Title, 1..3 = Heading 1..3 */
  headings: [HeadingStyle, HeadingStyle, HeadingStyle, HeadingStyle]
  components: Record<ComponentKind, ComponentStyle>
  footnoteNumbering: 'page' | 'continuous'
  footnoteSizePt: number
  pageNumbers: 'none' | 'bottom-right' | 'bottom-center'
}

// ───────────────────────── Ink (handwriting / drawing) ─────────────────────────

export type InkTool = 'pen' | 'pencil' | 'highlighter'
export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'arrow'

export interface InkStroke {
  id: string
  type: 'stroke'
  tool: InkTool
  color: string
  width: number
  opacity: number
  /** [x, y, pressure] in page coordinates (CSS px at 100 % zoom). */
  points: [number, number, number][]
  /** Constant width with no pressure taper (pieces of a shape left by the eraser). */
  even?: boolean
}

export interface InkShape {
  id: string
  type: 'shape'
  shape: ShapeKind
  color: string
  width: number
  opacity: number
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface InkText {
  id: string
  type: 'text'
  x: number
  y: number
  w: number
  /** Rendered height, measured after layout (used for selection and export). */
  h: number
  text: string
  color: string
  fontSize: number
}

/** Text markup made from a PDF text selection. */
export interface InkMarkup {
  id: string
  type: 'markup'
  markup: 'highlight' | 'underline' | 'strike'
  color: string
  rects: { x: number; y: number; w: number; h: number }[]
  text: string
}

export type InkElement = InkStroke | InkShape | InkText | InkMarkup
/** Elements keyed by zero-based page index. */
export type InkPages = Record<number, InkElement[]>

// ───────────────────────── Documents on disk ─────────────────────────

/** Header and footer content, as small ProseMirror documents. */
export interface HeaderFooter {
  header: unknown | null
  footer: unknown | null
  /** Used on the first page when differentFirst is on. */
  firstHeader: unknown | null
  firstFooter: unknown | null
  differentFirst: boolean
}

export interface NoteComment {
  id: string
  text: string
  /** The commented text at the time the comment was made. */
  quote: string
  createdAt: number
  updatedAt: number
  resolved: boolean
}

export interface NoteDoc {
  schemaVersion: number
  id: string
  /** ProseMirror JSON document. */
  content: unknown
  page: PageSetup
  format: NoteFormat
  ink: InkPages
  headerFooter: HeaderFooter
  comments: NoteComment[]
  /** Document languages (BCP 47 codes), used for spell checking and exports. */
  languages: string[]
  updatedAt: number
}

export interface VersionInfo {
  id: string
  createdAt: number
  sizeBytes: number
  words: number
}

export interface PdfBookmark {
  id: string
  page: number
  title: string
  createdAt: number
}

export interface PdfState {
  schemaVersion: number
  id: string
  annotations: InkPages
  bookmarks: PdfBookmark[]
  lastPage: number
  zoom: number
  fitMode: 'width' | 'page' | 'custom'
  updatedAt: number
}

export interface Template {
  id: string
  name: string
  description: string
  builtin: boolean
  content: unknown
  page: PageSetup
  format: NoteFormat
  headerFooter?: HeaderFooter
  updatedAt: number
}

export interface CopyOptions {
  name: string
  /** null = top level of the library */
  parentId: string | null
  includeComments: boolean
  includeAnnotations: boolean
}

// ───────────────────────── Settings ─────────────────────────

export interface Honorific {
  id: string
  arabic: string
  transliteration: string
  /** Shown as a quick-access button in the editor toolbar. */
  quick: boolean
  /** Keyboard shortcut such as "Ctrl+Alt+1" (empty = none). */
  shortcut: string
}

export type ThemeName = 'black' | 'white'
/** The interface's accent colour (see styles/tokens.css). */
export type AccentName = 'blue' | 'pink' | 'lavender' | 'green' | 'mono' | 'beige' | 'red' | 'custom'
/** The interface's overall look: Classic (defined edges), Ripple (blended, glowing, rippling) or Galaxy (among the stars). */
export type LookName = 'classic' | 'ripple' | 'galaxy'
export type DrawCursor = 'dot' | 'outline' | 'crosshair' | 'pen'

export interface Settings {
  schemaVersion: number
  onboardingDone: boolean
  theme: ThemeName
  accent: AccentName
  /** The colour picked on the colour wheel, used when the accent is 'custom' (#rrggbb). */
  customAccent: string
  look: LookName
  defaultPage: PageSetup
  defaultFormat: NoteFormat
  honorifics: Honorific[]
  /** Which built-in honorific arrangement the list was last brought up to date with (see upgradeHonorificDefaults). */
  honorificDefaults: number
  /** Version of the built-in block styles the saved defaults were upgraded to (see upgradeComponentDefaults). */
  componentDefaults: number
  /** Command id → chord; overrides the built-in defaults. */
  shortcuts: Record<string, string>
  sort: SortOrder
  sidebarWidth: number
  backup: {
    auto: 'off' | 'daily' | 'weekly'
    keep: number
    /** Empty string = default folder inside the Athar data directory. */
    folder: string
    lastBackupAt: number
  }
  spellcheck: boolean
  autosaveDelayMs: number
  /** Interface language code, or 'auto' to follow the computer. */
  uiLanguage: string
  /** Languages given to new notes. */
  defaultLanguages: string[]
  drawing: { cursor: DrawCursor; cursorSize: number }
  /** Installed fonts added through "More fonts", shown at the top of the font menu. */
  myFonts: string[]
}

export interface WorkspaceState {
  /** Serialized dockview layout (opaque to the main process). */
  layout: unknown | null
  expandedFolders: string[]
}

// ───────────────────────── Search ─────────────────────────

export interface SearchMatch {
  snippet: string
  /** Offsets of the matched text inside the snippet. */
  start: number
  end: number
  /** 1-based page for PDFs. */
  page?: number
}

export interface SearchResult {
  item: LibraryItem
  /** Folder names from the library root down to the item's parent. */
  path: string[]
  nameMatch: boolean
  matches: SearchMatch[]
  totalMatches: number
}

// ───────────────────────── Backup ─────────────────────────

export interface BackupInfo {
  file: string
  name: string
  createdAt: number
  sizeBytes: number
}

export interface ExportResult {
  ok: boolean
  path?: string
  canceled?: boolean
  error?: string
}
