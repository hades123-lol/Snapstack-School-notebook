import { asset } from './ui'

export async function getSharedPhotos(token: string) {
  const [id, created] = token.split('.')
  const key = new URL(asset('share-inbox'), location.href)
  key.searchParams.set('id', id)
  key.searchParams.set('created', created)
  if (!/^[a-f\d-]{36}$/i.test(id) || !/^\d{13}$/.test(created)) throw new Error('This photo share has expired.')
  const cache = await caches.open('snapstack-shared-photos-v1')
  const response = await cache.match(key)
  if (!response) throw new Error('This photo share has expired.')
  const data = await response.formData()
  const files = data.getAll('photos').filter((entry): entry is File => entry instanceof File)
  if (!files.length) throw new Error('This share has no photos.')
  return { files, remove: () => cache.delete(key) }
}

export function clearShareLink() {
  const url = new URL(location.href)
  url.searchParams.delete('shared')
  url.searchParams.delete('share-error')
  history.replaceState(history.state, '', url)
}
