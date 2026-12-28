import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { PrintView } from './features/export/PrintView'
import { arabicFamily, latinFamily } from './fonts/fonts'
import './styles/tokens.css'
import './styles/ui.css'
import './styles/layout.css'
import './styles/editor.css'
import './styles/pdf.css'
import './styles/docs.css'
import './styles/motion.css'
import './styles/ripple.css'

// Arabic text in the interface itself (names, honorific buttons, search) uses these.
arabicFamily('Noto Naskh Arabic', 1)
arabicFamily('Amiri', 1)
latinFamily('Calibri')

const printNoteId = new URLSearchParams(location.search).get('print')

createRoot(document.getElementById('root')!).render(<ErrorBoundary>{printNoteId ? <PrintView noteId={printNoteId} /> : <App />}</ErrorBoundary>)
