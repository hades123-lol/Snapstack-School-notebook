import { HardDrive, BookOpen, BookOpenCheck, Camera, CloudOff, Download, Eye, FileText, Keyboard, Layers, Lock, NotebookPen, Palette, ScanText, ShieldCheck, Smartphone, WifiOff } from 'lucide-react'
import { asset, Modal } from './ui'

export type InfoPage = 'guide' | 'privacy' | 'shortcuts'

export function InfoLinks({ onOpen }: { onOpen: (page: InfoPage, trigger: HTMLButtonElement) => void }) {
  return <nav className="info-links" aria-label="Help and privacy">
    <button type="button" onClick={event => onOpen('guide', event.currentTarget)}><BookOpen size={15} /> How to use</button>
    <button type="button" onClick={event => onOpen('privacy', event.currentTarget)}><ShieldCheck size={15} /> Privacy policy</button>
  </nav>
}

export function Welcome({ onStart, onOpen }: { onStart: () => void; onOpen: (page: InfoPage, trigger: HTMLButtonElement) => void }) {
  return <main className="welcome-screen">
    <section className="welcome-card" aria-labelledby="welcome-title">
      <div className="welcome-brand"><img src={asset('icon.svg')} alt="" width={34} height={34} /><span>Snapstack</span></div>
      <div className="welcome-hero" aria-hidden="true">
        <div className="wh-scan-card">
          <i /><i /><i /><i /><i /><i />
          <span className="wh-frame" />
          <b className="wh-line" />
        </div>
        <div className="wh-clean-card">
          <h4>Common forms</h4>
          <p><em /> Kinetic energy</p>
          <p><em /> Potential energy</p>
          <p><em /> Thermal energy</p>
          <p className="num"><em>1.</em> Identify the system</p>
          <p className="num"><em>2.</em> List all inputs</p>
        </div>
      </div>
      <div className="welcome-copy">
        <h1 id="welcome-title">Scan it once.<br />Keep it tidy.</h1>
        <p className="welcome-description">Turn photos of your notes into clean text, then study from them.</p>
      </div>
      <div className="welcome-actions">
        <button type="button" className="button primary welcome-start" onClick={onStart}>Get started</button>
        <p className="welcome-storage"><span><WifiOff size={14} /> Works offline</span><span><HardDrive size={14} /> No account</span></p>
        <InfoLinks onOpen={onOpen} />
      </div>
    </section>
  </main>
}

const steps = [
  { icon: NotebookPen, title: 'Make a subject and a note', text: 'Tap + beside Subjects to add a class, then New note. Edits save by themselves.' },
  { icon: Camera, title: 'Scan a page', text: 'Tap Scan to text, take a photo, crop it, and check the result against the picture.' },
  { icon: Palette, title: 'Style your notes', text: 'Use the format bar for fonts, sizes, colors, highlights, lists, quotes and callouts.' },
  { icon: BookOpenCheck, title: 'Study', text: 'Generate flashcards, then pick a mode: type the answer, multiple choice, true or false, or flip cards.' },
]

function Section({ icon: Icon, title, children }: { icon: typeof Eye; title: string; children: React.ReactNode }) {
  return <section className="info-section"><h3><Icon size={17} aria-hidden="true" />{title}</h3>{children}</section>
}

export function InfoBody({ page }: { page: InfoPage }) {
  return <>
    {page === 'guide' && <>
      <ol className="quick-steps">{steps.map(({ icon: Icon, title, text }, i) => <li key={title}><span className="step-num"><Icon size={18} /></span><div><strong>{i + 1}. {title}</strong><p>{text}</p></div></li>)}</ol>
      <Section icon={ScanText} title="Getting a clean scan">
        <ul>
          <li>Use good light and hold the phone straight above the page. Avoid shadows across the text.</li>
          <li>Crop close to the text. <strong>Auto-fit</strong> finds the text for you.</li>
          <li>Snapstack reads each photo several ways and keeps the best one. It also fixes tilted pages and dark backgrounds.</li>
          <li>Check words marked as uncertain against the photo. A <strong>Hard to read</strong> note comes with tips for a better retake.</li>
          <li>Try <strong>Enhanced scan</strong>, <strong>Read as table</strong> or <strong>Advanced Scan</strong> for tough pages.</li>
          <li>Use <strong>Scan an entire lecture</strong> to capture many slides at once. <strong>Save draft &amp; exit</strong> lets you finish later from <strong>Resume scan</strong>.</li>
        </ul>
      </Section>
      <Section icon={FileText} title="Writing and formatting">
        <ul>
          <li>Pick a block, then use the format bar. Choose from five fonts, sizes from 12 to 34, text colors and highlight colors.</li>
          <li>Block styles include headings, bullet and numbered lists, checklists, quotes, callouts, code, and dividers.</li>
          <li>Shortcuts: <strong>Ctrl/Cmd + B</strong>, <strong>I</strong> and <strong>U</strong> for bold, italic and underline.</li>
          <li>Use <strong>Find in note</strong> to jump to a word. <strong>Undo</strong> appears after you remove a block or add a scan.</li>
          <li>Set your default font and size in <strong>Settings</strong>.</li>
        </ul>
      </Section>
      <Section icon={Layers} title="Flashcards and quizzes">
        <ul>
          <li><strong>Generate flashcards</strong> builds fill-in-the-blank, identification and question cards from your notes. Untick any you don’t want.</li>
          <li>Choose a study mode before you start. <strong>Mixed quiz</strong> blends every type. Wrong answers come back at the end of the session.</li>
          <li>Typed answers allow small spelling slips and tell you when you are close.</li>
          <li>Cards return on a schedule: 1, 3, 7, 14, then 30 days. Choose <strong>Practice all</strong> to cram without changing the schedule.</li>
          <li>Set a daily goal in <strong>Settings</strong>.</li>
        </ul>
      </Section>
      <Section icon={Download} title="Export, share and back up">
        <ul>
          <li><strong>Export</strong> saves a PDF, Word, text, Markdown, web page or image file. PDF keeps your fonts, colors and highlights. Choose <strong>Reviewer PDF</strong> for key points, practice questions and an answer key.</li>
          <li><strong>Backup</strong> saves a JSON copy of your notebook. Restore it in another browser with <strong>Import backup</strong>.</li>
          <li><strong>Study packs</strong> share selected notes and cards with a classmate.</li>
          <li><strong>Recently deleted</strong> lets you recover a note before it is gone for good.</li>
        </ul>
      </Section>
      <Section icon={Smartphone} title="Install and use offline">
        <p>Choose <strong>Install Snapstack</strong> and follow your browser’s steps. Open the app online once and wait for <strong>Ready offline</strong> before you disconnect.</p>
      </Section>
    </>}
    {page === 'privacy' && <>
      <div className="privacy-highlights">
        <div><Lock size={20} /><strong>On your device</strong><small>Notes, photos and cards are stored in this browser.</small></div>
        <div><Eye size={20} /><strong>No tracking</strong><small>No accounts, ads or analytics.</small></div>
        <div><WifiOff size={20} /><strong>Works offline</strong><small>Scanning and quizzes run locally.</small></div>
      </div>
      <Section icon={Lock} title="What stays on this device">
        <p>Snapstack stores your notes, subjects, attached photos, scan drafts, flashcards and settings in this browser on this device. It has no accounts and no cloud sync. Scanning, summaries and flashcard generation run on your device, and your photos are never uploaded for processing. Advanced Scan downloads its model files once.</p>
      </Section>
      <Section icon={Camera} title="Camera and files">
        <p>Your browser opens the camera or file picker only when you choose to take a photo or select a file. Snapstack keeps attached copies in your notebook. Photos shared to Snapstack wait on this device until you open or dismiss them. Exported PDFs, study packs and backups can contain private schoolwork or photos, so check what is inside before you share them.</p>
      </Section>
      <Section icon={CloudOff} title="Website hosting">
        <p>When you open or update Snapstack online, the site host, Vercel, may receive technical information such as your IP address. This also applies when you download the Advanced Scan files.</p>
        <a href="https://vercel.com/legal/privacy-notice" target="_blank" rel="noreferrer">Read Vercel’s privacy notice</a>
      </Section>
      <Section icon={Download} title="Keep or delete your data">
        <p>Notes in <strong>Recently deleted</strong> stay on your device until you remove them. Clearing this site’s browser data can erase your notebook, so download a backup first. In <strong>Settings</strong> you can ask the browser to protect your data from automatic cleanup. PDFs and backups you saved are managed separately on your device.</p>
      </Section>
      <Section icon={ShieldCheck} title="Your choices">
        <p>You can delete any note, subject or flashcard at any time. Because nothing is sent to a server, we cannot recover your notebook if it is lost. Keep a backup of anything important.</p>
      </Section>
    </>}
    {page === 'shortcuts' && <>
      <dl className="shortcut-list">
        {[['Ctrl/Cmd + K', 'Search your notes'], ['Ctrl/Cmd + B', 'Bold the selected block'], ['Ctrl/Cmd + I', 'Italic'], ['Ctrl/Cmd + U', 'Underline'], ['Enter', 'New list item (in lists and checklists)'], ['Shift + Enter', 'New line inside a block'], ['Esc', 'Close a menu or dialog'], ['↑ ↓ Home End', 'Move through a dropdown list']].map(([key, text]) =>
          <div key={key}><dt><Keyboard size={14} /> <kbd>{key}</kbd></dt><dd>{text}</dd></div>)}
      </dl>
    </>}
  </>
}

export function InfoDialog({ page, onClose }: { page: InfoPage; onClose: () => void }) {
  const title = page === 'guide' ? 'How to use Snapstack' : page === 'privacy' ? 'Privacy policy' : 'Keyboard shortcuts'
  return <Modal title={title} onClose={onClose}>
    <div className="modal-body info-body"><InfoBody page={page} /></div>
    <footer className="modal-footer"><button type="button" className="button primary" onClick={onClose}>Done</button></footer>
  </Modal>
}
