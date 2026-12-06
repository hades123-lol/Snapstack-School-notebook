import { useEffect, useState, type ReactNode } from 'react'
import { Archive, BookOpen, Download, HardDrive, Keyboard, Monitor, Moon, RefreshCw, RotateCcw, ShieldCheck, Smartphone, Sun, Trash2 } from 'lucide-react'
import { Modal, Segmented, Select, Toggle } from './ui'
import { fonts, type FontKey } from './model'
import { fontLabels, fontStacks, sizeSteps } from './format'
import { resetSettings, updateSettings, useSettings, type Accent } from './settings'
import type { InfoPage } from './Onboarding'

export const APP_VERSION = '2.0.0'
const accents: { value: Accent; color: string; label: string }[] = [
  { value: 'violet', color: '#7c5cf0', label: 'Violet' }, { value: 'blue', color: '#3b82f6', label: 'Blue' },
  { value: 'teal', color: '#0fa5a0', label: 'Teal' }, { value: 'pink', color: '#e0489b', label: 'Pink' }, { value: 'orange', color: '#f0801f', label: 'Orange' },
]

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <section className="settings-group"><h3>{title}</h3>{hint && <p className="help">{hint}</p>}<div className="settings-card">{children}</div></section>
}
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="setting-row"><span className="setting-text"><strong>{label}</strong>{hint && <small>{hint}</small>}</span><div className="setting-control">{children}</div></div>
}

const bytes = (n: number) => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB'

export function Settings({ counts, offline, offlineReady, installed, canInstall, onInstall, onBackup, onTrash, onInfo, onShortcuts, onClose, onUpdate, updateReady }: {
  counts: { notes: number; subjects: number; cards: number }
  offline: boolean; offlineReady: boolean; installed: boolean; canInstall: boolean
  onInstall: () => void; onBackup: () => void; onTrash: () => void; onInfo: (page: InfoPage) => void; onShortcuts: () => void; onClose: () => void
  onUpdate: () => void; updateReady: boolean
}) {
  const s = useSettings()
  const [usage, setUsage] = useState<{ used: number; quota: number }>()
  const [persisted, setPersisted] = useState<boolean>()
  const [checking, setChecking] = useState('')
  useEffect(() => {
    navigator.storage?.estimate?.().then(e => setUsage({ used: e.usage ?? 0, quota: e.quota ?? 0 })).catch(() => {})
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {})
  }, [])
  async function keep() {
    try { setPersisted(await navigator.storage.persist()) } catch { setPersisted(false) }
  }
  async function check() {
    setChecking('Checking…')
    try {
      const reg = await navigator.serviceWorker?.getRegistration()
      if (!reg) { setChecking('Updates are checked automatically when you are online.'); return }
      await reg.update()
      setChecking(reg.waiting || updateReady ? 'An update is ready.' : 'You have the latest version.')
    } catch { setChecking(navigator.onLine ? 'Could not check right now.' : 'Connect to the internet to check.') }
  }
  const percent = usage?.quota ? Math.min(100, Math.max(1, Math.round(usage.used / usage.quota * 100))) : 0

  return <Modal title="Settings" onClose={onClose} wide>
    <div className="modal-body settings-body">
      <Group title="Appearance">
        <Row label="Theme"><Segmented label="Theme" value={s.theme} onChange={theme => updateSettings({ theme })}
          options={[{ value: 'system', label: 'Auto', icon: <Monitor size={15} /> }, { value: 'light', label: 'Light', icon: <Sun size={15} /> }, { value: 'dark', label: 'Dark', icon: <Moon size={15} /> }]} /></Row>
        <Row label="Accent color">
          <div className="accent-row" role="group" aria-label="Accent color">{accents.map(a => <button key={a.value} type="button" className={'accent-dot' + (s.accent === a.value ? ' on' : '')}
            style={{ background: a.color }} aria-label={a.label} aria-pressed={s.accent === a.value} onClick={() => updateSettings({ accent: a.value })} />)}</div>
        </Row>
        <Row label="Glass effect" hint="How frosted the panels look"><Segmented label="Glass effect" value={s.glass} onChange={glass => updateSettings({ glass })}
          options={[{ value: 'soft', label: 'Soft' }, { value: 'normal', label: 'Normal' }, { value: 'strong', label: 'Strong' }]} /></Row>
        <Toggle label="Compact layout" hint="Tighter spacing to fit more on screen" checked={s.compact} onChange={compact => updateSettings({ compact })} />
        <Toggle label="Reduce motion" hint="Turns off most animations" checked={s.reduceMotion} onChange={reduceMotion => updateSettings({ reduceMotion })} />
      </Group>

      <Group title="Notes" hint="Used for notes that have no font or size of their own.">
        <Row label="Default font"><Select compact label="Default font" value={s.font} onChange={(font: FontKey) => updateSettings({ font })}
          options={fonts.map(f => ({ value: f, label: fontLabels[f], style: { fontFamily: fontStacks[f] } }))} /></Row>
        <Row label="Default size"><Select compact label="Default size" value={String(s.size)} onChange={v => updateSettings({ size: Number(v) })}
          options={sizeSteps.map(n => ({ value: String(n), label: n + ' px' }))} /></Row>
        <Toggle label="Spell check" hint="Underline misspelled words while you type" checked={s.spellcheck} onChange={spellcheck => updateSettings({ spellcheck })} />
        <p className="settings-preview" style={{ fontFamily: fontStacks[s.font], fontSize: (s.font === 'hand' ? s.size * 1.18 : s.size) + 'px' }}>The quick brown fox jumps over the lazy dog.</p>
      </Group>

      <Group title="Scanning">
        <Toggle label="Review text before adding" hint="Check scanned text against the photo first" checked={s.reviewScan} onChange={reviewScan => updateSettings({ reviewScan })} />
        <Row label="Filter for attached photos" hint="Scan to text always reads the original photo"><Select compact label="Photo filter" value={s.scanFilter} onChange={scanFilter => updateSettings({ scanFilter })}
          options={[{ value: 'enhance', label: 'Document', hint: 'Removes shadows' }, { value: 'original', label: 'Original' }, { value: 'grayscale', label: 'Gray' }, { value: 'bw', label: 'Black & white' }]} /></Row>
      </Group>

      <Group title="Study">
        <Row label="Daily goal" hint="Cards to review each day"><Select compact label="Daily goal" value={String(s.dailyGoal)} onChange={v => updateSettings({ dailyGoal: Number(v) })}
          options={[5, 10, 15, 20, 30, 50].map(n => ({ value: String(n), label: n + ' cards' }))} /></Row>
        <Toggle label="Shuffle cards" hint="Mix the order in every session" checked={s.shuffle} onChange={shuffle => updateSettings({ shuffle })} />
        <Toggle label="Show hints" hint="Offer a nudge in typed questions" checked={s.showHints} onChange={showHints => updateSettings({ showHints })} />
      </Group>

      <Group title="Storage and data">
        <div className="storage-card">
          <HardDrive size={20} aria-hidden="true" />
          <div><strong>{counts.notes} {counts.notes === 1 ? 'note' : 'notes'} · {counts.subjects} subjects · {counts.cards} cards</strong>
            <small>{usage ? bytes(usage.used) + ' used on this device' : 'Stored on this device only'}</small>
            {usage && usage.quota > 0 && <progress className="scan-progress" aria-label="Storage used" max={100} value={percent} />}</div>
        </div>
        <Row label="Protect from cleanup" hint={persisted ? 'Your browser will keep this notebook when space runs low.' : 'Ask the browser not to clear your notebook automatically.'}>
          <button className="button secondary" disabled={persisted === true || !navigator.storage?.persist} onClick={() => void keep()}>{persisted ? 'Protected' : 'Protect'}</button>
        </Row>
        <Row label="Backup and restore" hint="Save a copy or move to another device"><button className="button secondary" onClick={onBackup}><Archive size={16} /> Open</button></Row>
        <Row label="Recently deleted" hint="Recover notes before they are gone"><button className="button secondary" onClick={onTrash}><Trash2 size={16} /> Open</button></Row>
      </Group>

      <Group title="App">
        <Row label="Offline" hint={offline ? 'You are offline right now.' : offlineReady ? 'Ready to use without internet.' : 'Setting up offline use…'}>
          <span className={'status-pill' + (offlineReady || offline ? ' ok' : '')}>{offline ? 'Offline' : offlineReady ? 'Ready' : 'Preparing'}</span></Row>
        {!installed && <Row label="Install Snapstack" hint="Add it to your home screen"><button className="button secondary" onClick={onInstall}><Smartphone size={16} /> {canInstall ? 'Install' : 'How'}</button></Row>}
        <Row label={'Version ' + APP_VERSION} hint={checking || (updateReady ? 'An update is ready.' : 'Check if a newer version is available')}>
          {updateReady ? <button className="button primary" onClick={onUpdate}><Download size={16} /> Update</button>
            : <button className="button secondary" onClick={() => void check()}><RefreshCw size={16} /> Check</button>}</Row>
      </Group>

      <Group title="Help and legal">
        <Row label="How to use Snapstack"><button className="button secondary" onClick={() => onInfo('guide')}><BookOpen size={16} /> Open</button></Row>
        <Row label="Privacy policy"><button className="button secondary" onClick={() => onInfo('privacy')}><ShieldCheck size={16} /> Open</button></Row>
        <Row label="Keyboard shortcuts"><button className="button secondary" onClick={onShortcuts}><Keyboard size={16} /> View</button></Row>
        <Row label="Reset settings" hint="Your notes are not affected"><button className="button secondary" onClick={resetSettings}><RotateCcw size={16} /> Reset</button></Row>
      </Group>
    </div>
    <footer className="modal-footer"><button type="button" className="button primary" onClick={onClose}>Done</button></footer>
  </Modal>
}
