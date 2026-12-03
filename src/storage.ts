import { startingLibrary, type Library } from './model'

const memoryScans = new Map<string, Blob>()
let directory: FileSystemDirectoryHandle | undefined
let queue = Promise.resolve()
let lastSaved: string | undefined

export async function openLibrary() {
  try {
    const root = await navigator.storage.getDirectory()
    directory = await root.getDirectoryHandle('snapstack', { create: true })
    try {
      const snapshot = await (await directory.getFileHandle('library.json')).getFile()
      if (snapshot.size === 0) return { library: startingLibrary(), persistent: true, error: '' }
      lastSaved = await snapshot.text()
      const library = JSON.parse(lastSaved) as Library
      if (library.version !== 1 || !Array.isArray(library.notes) || !Array.isArray(library.subjects)) {
        throw new Error('Unsupported notebook file')
      }
      return { library, persistent: true, error: '' }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') {
        return { library: startingLibrary(), persistent: true, error: '' }
      }
      directory = undefined
      return { library: startingLibrary(), persistent: false, error: 'Saved notes could not be opened. Changes in this tab are temporary.' }
    }
  } catch {
    return { library: startingLibrary(), persistent: false, error: 'Device storage is unavailable. Download your work before closing this tab.' }
  }
}

async function putFile(name: string, bytes: Blob | string) {
  if (!directory) throw new Error('Device storage is unavailable')
  const handle = await directory.getFileHandle(name, { create: true })
  const stream = await handle.createWritable()
  try {
    await stream.write(bytes)
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => {})
    throw error
  }
}

export function saveLibrary(library: Library) {
  const snapshot = JSON.stringify(library)
  const persist = async () => {
    if (!directory) throw new Error('Device storage is unavailable')
    let existing: string | undefined
    try {
      existing = await (await (await directory.getFileHandle('library.json')).getFile()).text()
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error
    }
    if ((existing || undefined) !== lastSaved) throw new Error('Snapstack is open in another tab that saved changes. Export this draft before reloading.')
    await putFile('library.json', snapshot)
    lastSaved = snapshot
  }
  const write = queue.then(() => navigator.locks ? navigator.locks.request('snapstack-library', persist) : persist())
  queue = write.catch(() => {})
  return write
}

export async function saveScan(file: string, data: Blob) {
  if (directory) await putFile(file, data)
  else memoryScans.set(file, data)
}

export async function readScan(file: string): Promise<Blob> {
  const inMemory = memoryScans.get(file)
  if (inMemory) return inMemory
  if (!directory) throw new Error('Scan unavailable')
  return (await directory.getFileHandle(file)).getFile()
}

export async function pruneScans(library: Library) {
  const notes = [...library.notes, ...(library.trash ?? []).map(entry => entry.note)]
  const live = new Set(notes.flatMap(note => note.blocks.flatMap(block => block.kind === 'scan' ? [block.file] : [])))
  for (const file of memoryScans.keys()) {
    if (!live.has(file)) memoryScans.delete(file)
  }
  if (!directory) return
  // Remove files queued by explicit edits only after their library snapshot is saved.
  await Promise.all([...retiredScans].filter(file => !live.has(file)).map(async file => {
    try {
      await directory?.removeEntry(file)
      retiredScans.delete(file)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') retiredScans.delete(file)
    }
  }))
}

const retiredScans = new Set<string>()
export function retireScan(file: string) {
  retiredScans.add(file)
}




export async function discardScans(files: string[]) {
  await Promise.all(files.map(async file => {
    memoryScans.delete(file)
    try { await directory?.removeEntry(file) } catch { /* A staged file may never have been written. */ }
  }))
}
