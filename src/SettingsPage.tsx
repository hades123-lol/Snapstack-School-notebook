import { useEffect, useState, type ReactNode } from 'react'
import { Archive, BookOpen, ChevronLeft, Moon, Sun, Download, Gauge, HardDrive, Keyboard, NotebookPen, Palette, RefreshCw, RotateCcw, ScanLine, ShieldCheck, Smartphone, Trash2, WifiOff } from 'lucide-react'
import { Select, Toggle } from './ui'
import { fonts, type FontKey } from './model'
import { fontLabels, fontStacks, sizeSteps } from './format'
import { BACKUP_DAYS, daysSinceBackup, resetSettings, setTheme, updateSettings, useSettings } from './settings'
import { InfoBody } from './Onboarding'

export const APP_VERSION = '4.0.0'

type SectionId = 'appearance' | 'notes' | 'scanning' | 'study' | 'storage' | 'app' | 'guide' | 'privacy' | 'shortcuts'

const bytes = (n: number) => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB'

function useWide() {
  const query = '(min-width: 980px)'
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const change = () => setWide(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  return wide
}

function backupHint(last: number) {
  const days = daysSinceBackup(last)
  return days === undefined ? 'You have not backed up yet' : days === 0 ? 'Last backup was today' : 'Last backup was ' + days + (days === 1 ? ' day ago' : ' days ago')
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="setting-row"><span className="setting-text"><strong>{label}</strong>{hint && <small>{hint}</small>}</span><div className="setting-control">{children}</div></div>
}

export function SettingsPage({ counts, offline, offlineReady, installed, canInstall, onInstall, onBackup, onTrash, onUpdate, updateReady }: {
  counts: { notes: number; subjects: number; cards: number }
  offline: boolean; offlineReady: boolean; installed: boolean; canInstall: boolean
  onInstall: () => void; onBackup: () => void; onTrash: () => void; onUpdate: () => void; updateReady: boolean
}) {
  const s = useSettings()
  const wide = useWide()
  const [picked, setPicked] = useState<SectionId>()
  const section = picked ?? (wide ? 'appearance' : undefined)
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

  const groups: { title: string; items: { id: SectionId; icon: typeof Palette; name: string; sum: string }[] }[] = [
    { title: 'Personalization', items: [
      { id: 'appearance', icon: Palette, name: 'Appearance', sum: 'Theme, font and text size' },
    ] },
    { title: 'Scanning & study', items: [
      { id: 'scanning', icon: ScanLine, name: 'Scanning', sum: s.reviewScan ? 'Review before adding' : 'Add right away' },
      { id: 'study', icon: Gauge, name: 'Study', sum: 'Daily goal · Shuffle · Hints' },
    ] },
    { title: 'Data', items: [
      { id: 'storage', icon: HardDrive, name: 'Storage & backup', sum: counts.notes + (counts.notes === 1 ? ' note' : ' notes') + ' on this device' },
      { id: 'privacy', icon: ShieldCheck, name: 'Privacy', sum: 'How your notes are handled' },
    ] },
    { title: 'More', items: [
      { id: 'guide', icon: BookOpen, name: 'How to use', sum: 'Scan, format, study, export' },
      { id: 'app', icon: Smartphone, name: 'Install and offline', sum: offline ? 'Offline now' : offlineReady ? 'Ready offline' : 'Preparing' },
      { id: 'shortcuts', icon: Keyboard, name: 'Keyboard shortcuts', sum: 'For computers' },
    ] },
  ]
  const sizeChoices = [{ label: 'S', value: 14 }, { label: 'M', value: 16 }, { label: 'L', value: 20 }, { label: 'XL', value: 26 }]
  const nearestSize = sizeChoices.reduce((best, item) => Math.abs(item.value - s.size) < Math.abs(best.value - s.size) ? item : best).value

  return <div className={'settings' + (section ? ' has-detail' : '')}>
    <div className="view-head rise"><div><h1>Settings</h1></div></div>
    {section && <div className="sub-head"><button type="button" className="sub-back" aria-label="Back to settings" onClick={() => setPicked(undefined)}><ChevronLeft size={20} /></button>
      <strong>{groups.flatMap(group => group.items).find(item => item.id === section)?.name}</strong><span /></div>}
    <div className="settings-layout">
      <div className="settings-list">
        <label className="quick-theme rise" style={{ '--i': 0 } as React.CSSProperties}>
          <span className="sl-ico hot">{s.theme === 'dark' ? <Moon size={20} /> : <Sun size={20} />}</span>
          <span className="sl-text"><strong>Dark mode</strong><span className="sl-sum">{s.theme === 'dark' ? 'On' : 'Off'}</span></span>
          <span className="switch"><input type="checkbox" role="switch" checked={s.theme === 'dark'} onChange={event => setTheme(event.target.checked ? 'dark' : 'light')} aria-label="Dark mode" /><i /></span>
        </label>
        {groups.map((group, g) => <div className="sl-group rise" style={{ '--i': g + 1 } as React.CSSProperties} key={group.title}>
          <h3>{group.title}</h3>
          <div className="sl-rows">{group.items.map(item => <button key={item.id} type="button" aria-current={section === item.id} onClick={() => setPicked(item.id)}>
            <span className="sl-ico"><item.icon size={21} /></span>
            <span className="sl-text"><strong>{item.name}</strong><span className="sl-sum">{item.sum}</span></span>
          </button>)}</div>
        </div>)}
        <p className="made-by">Developed by Joshua Labrador</p>
      </div>
      <div className="settings-detail" key={section ?? 'list'}>
        {section && <button type="button" className="back" onClick={() => setPicked(undefined)}><ChevronLeft size={20} /> Settings</button>}

        {section === 'appearance' && <div className="group">
          <h2>Appearance</h2>
          <p className="group-cap">Theme</p>
          <div className="themes" role="radiogroup" aria-label="Theme">
            {(['light', 'dark'] as const).map(mode => <label className="swatch" data-mode={mode} key={mode}>
              <input type="radio" name="theme" checked={s.theme === mode} onChange={() => setTheme(mode)} />
              <span className="sw-art"><i /></span>
              <span className="sw-name">{mode === 'light' ? 'Light' : 'Dark'}</span>
            </label>)}
          </div>
          <p className="group-cap">Text</p>
          <div className="stack text-card">
            <p className="field-cap">Font</p>
            <div className="seg" role="radiogroup" aria-label="Default font">
              {fonts.map(f => <button key={f} type="button" role="radio" aria-checked={s.font === f} className={s.font === f ? 'on' : ''} onClick={() => updateSettings({ font: f as FontKey })}>{fontLabels[f]}</button>)}
            </div>
            <p className="field-cap">Size</p>
            <div className="seg" role="radiogroup" aria-label="Default size">
              {sizeChoices.map(item => <button key={item.label} type="button" role="radio" aria-checked={nearestSize === item.value} className={nearestSize === item.value ? 'on' : ''} onClick={() => updateSettings({ size: item.value })}>{item.label}</button>)}
            </div>
          </div>
          <div className="stack preview-card">
            <p className="preview-title">Preview</p>
            <p className="settings-preview" style={{ fontFamily: fontStacks[s.font], fontSize: (s.font === 'hand' ? s.size * 1.18 : s.size) + 'px' }}>Energy cannot be created or destroyed, only transformed.</p>
          </div>
          <div className="stack">
            <Toggle label="Spell check" checked={s.spellcheck} onChange={spellcheck => updateSettings({ spellcheck })} />
          </div>
        </div>}

        {section === 'scanning' && <div className="group">
          <h2>Scanning</h2>
          <div className="stack">
            <Toggle label="Review text before adding" checked={s.reviewScan} onChange={reviewScan => updateSettings({ reviewScan })} />
            <Row label="Filter for attached photos"><Select compact label="Photo filter" value={s.scanFilter} onChange={scanFilter => updateSettings({ scanFilter })}
              options={[{ value: 'enhance', label: 'Document', hint: 'Removes shadows' }, { value: 'original', label: 'Original' }, { value: 'grayscale', label: 'Gray' }, { value: 'bw', label: 'Black & white' }]} /></Row>
          </div>
          <p className="group-cap">Advanced Scan</p>
          <div className="stack">
            <Row label="Advanced Scan" hint="58 MB one-time download"><span className="status-pill"><ScanLine size={14} /> In Review scan</span></Row>
          </div>
        </div>}

        {section === 'study' && <div className="group">
          <h2>Study</h2>
          <div className="stack">
            <Row label="Daily goal"><Select compact label="Daily goal" value={String(s.dailyGoal)} onChange={v => updateSettings({ dailyGoal: Number(v) })}
              options={[5, 10, 15, 20, 30, 50].map(n => ({ value: String(n), label: n + ' cards' }))} /></Row>
            <Toggle label="Shuffle cards" checked={s.shuffle} onChange={shuffle => updateSettings({ shuffle })} />
            <Toggle label="Show hints" checked={s.showHints} onChange={showHints => updateSettings({ showHints })} />
          </div>
        </div>}

        {section === 'storage' && <div className="group">
          <h2>Storage and backup</h2>
          <div className="stack">
            <div className="storage-card">
              <HardDrive size={20} aria-hidden="true" />
              <div><strong>{counts.notes} {counts.notes === 1 ? 'note' : 'notes'} · {counts.subjects} subjects · {counts.cards} cards</strong>
                <small>{usage ? bytes(usage.used) + ' used on this device' : 'Stored on this device only'}</small>
                {usage && usage.quota > 0 && <progress className="scan-progress" aria-label="Storage used" max={100} value={percent} />}</div>
            </div>
            <Row label="Protect from cleanup" hint={persisted ? 'On' : undefined}>
              <button className="button secondary" disabled={persisted === true || !navigator.storage?.persist} onClick={() => void keep()}>{persisted ? 'Protected' : 'Protect'}</button>
            </Row>
            <Row label="Back up now" hint={backupHint(s.lastBackup)}><button className="button primary" onClick={onBackup}><Archive size={16} /> Back up</button></Row>
            <Toggle label="Backup reminder" hint={'Every ' + BACKUP_DAYS + ' days'} checked={s.backupReminder} onChange={backupReminder => updateSettings({ backupReminder })} />
            <Row label="Restore"><button className="button secondary" onClick={onBackup}><Archive size={16} /> Open</button></Row>
            <Row label="Recently deleted"><button className="button secondary" onClick={onTrash}><Trash2 size={16} /> Open</button></Row>
            <Row label="Reset settings"><button className="button secondary" onClick={resetSettings}><RotateCcw size={16} /> Reset</button></Row>
          </div>
        </div>}

        {section === 'app' && <div className="group">
          <h2>Install and offline</h2>
          <div className="stack">
            <Row label="Offline" hint={offline ? 'You are offline right now.' : offlineReady ? 'Ready to use without internet.' : 'Setting up offline use…'}>
              <span className={'status-pill' + (offlineReady || offline ? ' ok' : '')}><WifiOff size={14} /> {offline ? 'Offline' : offlineReady ? 'Ready' : 'Preparing'}</span></Row>
            {!installed && <Row label="Install Snapstack"><button className="button secondary" onClick={onInstall}><Smartphone size={16} /> {canInstall ? 'Install' : 'How'}</button></Row>}
            <Row label={'Version ' + APP_VERSION} hint={checking || (updateReady ? 'An update is ready.' : undefined)}>
              {updateReady ? <button className="button primary" onClick={onUpdate}><Download size={16} /> Update</button>
                : <button className="button secondary" onClick={() => void check()}><RefreshCw size={16} /> Check</button>}</Row>
          </div>
        </div>}

        {(section === 'guide' || section === 'privacy' || section === 'shortcuts') && <div className="group info-group">
          <h2>{section === 'guide' ? 'How to use Snapstack' : section === 'privacy' ? 'Privacy policy' : 'Keyboard shortcuts'}</h2>
          <div className="info-body"><InfoBody page={section} /></div>
        </div>}
      </div>
    </div>
  </div>
}
