import type { Filter, Point } from './image'
import type { ScanPart } from './scanLayout'
import type { ScanQuality } from './recognize'

export type CropDraft = { prepared: File[]; rotation: number; filter: Filter; points: Point[] }
export type ReviewDraft = { parts: ScanPart[][]; index: number; quality?: (ScanQuality | undefined)[]; tips?: string[][] }
export type ScanDraft = {
  id: string
  version: string
  note?: string
  after: string | null
  lecture?: boolean
  subject?: string
  autoAdd?: boolean
  stage: 'collect' | 'crop' | 'read' | 'review'
  files: File[]
  crop?: CropDraft
  text?: ReviewDraft
}

let connection: Promise<IDBDatabase> | undefined
function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('snapstack-scan-draft', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts')
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); connection = undefined }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => { connection = undefined; throw error })
  return connection
}

export async function loadDraft(): Promise<ScanDraft | undefined> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const request = db.transaction('drafts').objectStore('drafts').get('current')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function writeDraft(expected: string | undefined, draft?: ScanDraft) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('drafts', 'readwrite')
    const drafts = transaction.objectStore('drafts')
    const request = drafts.get('current')
    let conflict = false
    request.onsuccess = () => {
      if (request.result?.version !== expected) {
        conflict = true
        transaction.abort()
      } else if (draft) drafts.put(draft, 'current')
      else drafts.delete('current')
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(conflict ? new Error('This scan draft changed in another tab.') : transaction.error)
  })
}
