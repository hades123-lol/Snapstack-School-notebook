import { ArrowRight, BookOpen, ShieldCheck } from 'lucide-react'
import { asset, Modal } from './ui'

export type InfoPage = 'guide' | 'privacy'

export function InfoLinks({ onOpen }: { onOpen: (page: InfoPage, trigger: HTMLButtonElement) => void }) {
  return <nav className="info-links" aria-label="Help and privacy">
    <button type="button" onClick={event => onOpen('guide', event.currentTarget)}><BookOpen size={15} /> How to use</button>
    <button type="button" onClick={event => onOpen('privacy', event.currentTarget)}><ShieldCheck size={15} /> Privacy policy</button>
  </nav>
}

export function Welcome({ onStart, onOpen }: { onStart: () => void; onOpen: (page: InfoPage, trigger: HTMLButtonElement) => void }) {
  return <main className="welcome-screen">
    <section className="welcome-card" aria-labelledby="welcome-title">
      <img className="welcome-logo" src={asset('icon.svg')} alt="" width={64} height={64} />
      <h1 id="welcome-title">Snapstack</h1>
      <p className="welcome-description">Scan slides into editable notes and turn them into flashcards for your next review.</p>
      <button type="button" className="button primary welcome-start" onClick={onStart}>Get started <ArrowRight size={17} /></button>
      <p className="welcome-storage">Your notebook is saved in this browser on this device.</p>
      <InfoLinks onOpen={onOpen} />
    </section>
  </main>
}

export function InfoDialog({ page, onClose }: { page: InfoPage; onClose: () => void }) {
  return <Modal title={page === 'guide' ? 'How to use Snapstack' : 'Privacy policy'} onClose={onClose}>
    <div className="modal-body info-body">
      {page === 'guide' ? <>
        <section>
          <h3>Organize your notes</h3>
          <p>Use <strong>+</strong> next to <strong>Subjects</strong> to add a class. Choose <strong>Templates</strong> for lecture notes, a lab report, a group meeting, or your own layout. Choose <strong>New note</strong> to start writing. Edits save automatically when browser storage is available. Use <strong>Find in note</strong> to jump to a word and <strong>Undo</strong> after removing a text block or adding a scan.</p>
        </section>
        <section>
          <h3>Turn a photo into text</h3>
          <p>Choose <strong>Scan to text</strong> and take a photo or pick an image. Crop it around the text or choose <strong>Use original</strong>. Check and edit the text before adding it to your note. Snapstack flags uncertain words so you can compare them with the photo. If available, choose Try Advanced Scan to read a photo online over Wi-Fi or mobile data. Choose <strong>Save draft &amp; exit</strong> to continue from <strong>Resume scan</strong> later. Use <strong>Crop or rotate</strong>, <strong>Retake photo</strong>, or <strong>Enhanced scan</strong> to try a different reading of a slide. For a batch, choose <strong>Scan an entire lecture</strong> in the scan menu. On supported Android browsers, install Snapstack and choose it from the Gallery or Files share menu to open a photo directly. Use <strong>Add photo</strong> to keep an image in the note.</p>
        </section>
        <section>
          <h3>Review for class</h3>
          <p>Open a note and choose <strong>Summarize</strong> for key points. In <strong>Study</strong>, choose <strong>Generate flashcards</strong> and pick the notes you want to review. Check the suggested cards before adding them. In a review session, type your answer and choose <strong>Check answer</strong> to compare it with the saved answer. Choose <strong>Practice missed cards</strong> to revisit cards you marked <strong>Review again</strong>.</p>
        </section>
        <section>
          <h3>Export, back up, or recover notes</h3>
          <p>Use <strong>Export PDF</strong> for a copy you can print or share. Choose <strong>Reviewer PDF</strong> there for key points, practice questions, and an answer key. To move or recover a notebook, download a JSON backup from <strong>Backup</strong>, then use <strong>Import backup</strong> in the destination browser. <strong>Recently deleted</strong> lets you recover notes before permanent deletion.</p>
        </section>
        <section>
          <h3>Share notes and flashcards</h3>
          <p>Open <strong>Study packs</strong> and choose the notes to send. Review what will be included before downloading or sharing the file. A classmate can open <strong>Import pack</strong> to add copies.</p>
        </section>
        <section>
          <h3>Install and use offline</h3>
          <p>Choose <strong>Install Snapstack</strong> in the sidebar and follow your browser’s instructions. Open the app online first and wait for <strong>Ready offline</strong> before you disconnect.</p>
        </section>
      </> : <>
        <section>
          <h3>What stays on this device</h3>
          <p>Snapstack stores your notes, subjects, attached photos, scan drafts, and flashcards in this browser on this device. It has no accounts or cloud sync. Offline scanning, summaries, and flashcards run on your device. If you choose Advanced Scan and confirm the upload, Snapstack sends only the selected photo through Vercel to Microsoft Azure for text and layout recognition.</p>
        </section>
        <section>
          <h3>Camera and files</h3>
          <p>Your browser opens the camera or file picker when you choose to take a photo or select a file. Snapstack reads the files you select and keeps attached copies in your notebook. Photos shared to Snapstack wait on this device until you open or dismiss them. Exported PDFs, study packs, and backup files can contain private schoolwork or photos, so check what’s inside before sharing them.</p>
        </section>
        <section>
          <h3>Website hosting</h3>
          <p>When you open or update Snapstack online, the site host, Vercel, may receive technical information such as your IP address. Advanced Scan sends the photo you confirm. The rest of your notebook stays on this device.</p>
          <a href="https://vercel.com/legal/privacy-notice" target="_blank" rel="noreferrer">Read Vercel’s privacy notice</a>
        </section>
        <section>
          <h3>Keep or delete your data</h3>
          <p>Notes in <strong>Recently deleted</strong> remain on your device until removed. Clearing this site’s browser data can erase your notebook. Download a backup first if you want to keep a copy. PDFs and backups you already saved are managed separately on your device.</p>
        </section>
      </>}
    </div>
    <footer className="modal-footer"><button type="button" className="button primary" onClick={onClose}>Done</button></footer>
  </Modal>
}
