import { useSyncExternalStore } from 'react'
import { fonts, type FontKey } from './model'

export type Theme = 'light' | 'dark'
export type ScanFilter = 'original' | 'enhance' | 'grayscale' | 'bw'
export type Settings = {
  theme: Theme
  font: FontKey; size: number; spellcheck: boolean
  reviewScan: boolean; scanFilter: ScanFilter
  dailyGoal: number; shuffle: boolean; showHints: boolean
  lastBackup: number; backupReminder: boolean
}
export const defaults: Settings = {
  theme: 'light',
  font: 'sans', size: 16, spellcheck: true,
  reviewScan: true, scanFilter: 'enhance',
  dailyGoal: 10, shuffle: true, showHints: true,
  lastBackup: 0, backupReminder: true,
}
const KEY = 'snapstack:settings'
const themes = ['light', 'dark'], filters = ['original', 'enhance', 'grayscale', 'bw']

function systemTheme(): Theme {
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' } catch { return 'light' }
}

function read(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    const pick = <T,>(value: unknown, list: readonly T[], fallback: T) => list.includes(value as T) ? value as T : fallback
    const bool = (value: unknown, fallback: boolean) => typeof value === 'boolean' ? value : fallback
    const num = (value: unknown, min: number, max: number, fallback: number) => typeof value === 'number' && value >= min && value <= max ? Math.round(value) : fallback
    return {
      theme: pick(raw.theme, themes, systemTheme()) as Theme,
      font: pick(raw.font, fonts, defaults.font), size: num(raw.size, 12, 34, defaults.size), spellcheck: bool(raw.spellcheck, defaults.spellcheck),
      reviewScan: bool(raw.reviewScan, defaults.reviewScan), scanFilter: pick(raw.scanFilter, filters, defaults.scanFilter) as ScanFilter,
      dailyGoal: num(raw.dailyGoal, 1, 100, defaults.dailyGoal), shuffle: bool(raw.shuffle, defaults.shuffle), showHints: bool(raw.showHints, defaults.showHints),
      lastBackup: typeof raw.lastBackup === 'number' && raw.lastBackup > 0 ? raw.lastBackup : 0, backupReminder: bool(raw.backupReminder, defaults.backupReminder),
    }
  } catch { return { ...defaults } }
}

let current = read()
const listeners = new Set<() => void>()

export function applySettings(settings: Settings = current) {
  const root = document.documentElement
  const dark = settings.theme === 'dark'
  root.dataset.theme = dark ? 'dark' : 'light'
  root.style.colorScheme = dark ? 'dark' : 'light'
  root.style.background = dark ? '#0c0d0f' : '#ececee'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0c0d0f' : '#ececee')
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(current)) } catch { /* private mode: keep in memory */ }
  applySettings()
  listeners.forEach(listener => listener())
}
export function resetSettings() { updateSettings({ ...defaults }) }
export const getSettings = () => current

export function useSettings(): Settings {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener) }, () => current)
}

/** Fades colors when the theme flips, like Sukli and Bundy. */
export function setTheme(theme: Theme) {
  const root = document.documentElement
  root.classList.add('theming')
  updateSettings({ theme })
  window.setTimeout(() => root.classList.remove('theming'), 600)
}

export function watchSystemTheme() {
  /* Light or dark only: the first visit follows the device, after that the person chooses. */
  return () => {}
}

export const BACKUP_DAYS = 7
/** Whole days since the last backup, or undefined when there has never been one. */
export function daysSinceBackup(last: number, now = Date.now()) { return last > 0 ? Math.floor((now - last) / 86_400_000) : undefined }
