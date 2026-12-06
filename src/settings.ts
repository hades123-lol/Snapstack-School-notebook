import { useSyncExternalStore } from 'react'
import { fonts, type FontKey } from './model'

export type Theme = 'system' | 'light' | 'dark'
export type Accent = 'violet' | 'blue' | 'teal' | 'pink' | 'orange'
export type Glass = 'soft' | 'normal' | 'strong'
export type ScanFilter = 'original' | 'enhance' | 'grayscale' | 'bw'
export type Settings = {
  theme: Theme; accent: Accent; glass: Glass; reduceMotion: boolean; compact: boolean
  font: FontKey; size: number; spellcheck: boolean
  reviewScan: boolean; scanFilter: ScanFilter
  dailyGoal: number; shuffle: boolean; showHints: boolean
}
export const defaults: Settings = {
  theme: 'system', accent: 'violet', glass: 'normal', reduceMotion: false, compact: false,
  font: 'sans', size: 16, spellcheck: true,
  reviewScan: true, scanFilter: 'enhance',
  dailyGoal: 10, shuffle: true, showHints: true,
}
const KEY = 'snapstack:settings'
const themes = ['system', 'light', 'dark'], accents = ['violet', 'blue', 'teal', 'pink', 'orange'], glasses = ['soft', 'normal', 'strong'], filters = ['original', 'enhance', 'grayscale', 'bw']

function read(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    const pick = <T,>(value: unknown, list: readonly T[], fallback: T) => list.includes(value as T) ? value as T : fallback
    const bool = (value: unknown, fallback: boolean) => typeof value === 'boolean' ? value : fallback
    const num = (value: unknown, min: number, max: number, fallback: number) => typeof value === 'number' && value >= min && value <= max ? Math.round(value) : fallback
    return {
      theme: pick(raw.theme, themes, defaults.theme) as Theme, accent: pick(raw.accent, accents, defaults.accent) as Accent,
      glass: pick(raw.glass, glasses, defaults.glass) as Glass, reduceMotion: bool(raw.reduceMotion, defaults.reduceMotion), compact: bool(raw.compact, defaults.compact),
      font: pick(raw.font, fonts, defaults.font), size: num(raw.size, 12, 34, defaults.size), spellcheck: bool(raw.spellcheck, defaults.spellcheck),
      reviewScan: bool(raw.reviewScan, defaults.reviewScan), scanFilter: pick(raw.scanFilter, filters, defaults.scanFilter) as ScanFilter,
      dailyGoal: num(raw.dailyGoal, 1, 100, defaults.dailyGoal), shuffle: bool(raw.shuffle, defaults.shuffle), showHints: bool(raw.showHints, defaults.showHints),
    }
  } catch { return { ...defaults } }
}

let current = read()
const listeners = new Set<() => void>()

export function applySettings(settings: Settings = current) {
  const root = document.documentElement
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  root.dataset.theme = dark ? 'dark' : 'light'
  root.dataset.accent = settings.accent
  root.dataset.glass = settings.glass
  root.dataset.motion = settings.reduceMotion ? 'reduce' : 'full'
  root.dataset.density = settings.compact ? 'compact' : 'comfortable'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f0d1a' : '#f3effd')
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

export function watchSystemTheme() {
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  const change = () => { if (current.theme === 'system') applySettings() }
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}
