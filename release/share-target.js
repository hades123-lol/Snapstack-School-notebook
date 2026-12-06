/* The share POST is handled on the device before it can reach the host. */
const shareInbox = 'snapstack-shared-photos-v1'
const shareRoute = new URL('share-in', self.registration.scope)
const shareLimit = 64 * 1024 * 1024

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'POST' || request.url !== shareRoute.href) return
  event.respondWith(receivePhotos(request))
})

async function receivePhotos(request) {
  const destination = new URL(self.registration.scope)
  try {
    const data = await request.formData()
    const photos = data.getAll('photos').filter(file => typeof file !== 'string' && file.type.startsWith('image/') && file.size > 0)
    if (!photos.length || photos.length > 30 || photos.reduce((total, file) => total + file.size, 0) > shareLimit) {
      destination.searchParams.set('share-error', 'photos')
    } else {
      const inbox = await caches.open(shareInbox)
      // Expire abandoned shares while keeping each new share independent.
      const cutoff = Date.now() - 24 * 60 * 60 * 1000
      const entries = await inbox.keys()
      await Promise.all(entries.filter(entry => Number(new URL(entry.url).searchParams.get('created')) < cutoff)
        .map(entry => inbox.delete(entry)))
      const key = new URL('share-inbox', self.registration.scope)
      key.searchParams.set('id', crypto.randomUUID())
      key.searchParams.set('created', String(Date.now()))
      const payload = new FormData()
      for (const photo of photos) payload.append('photos', photo)
      await inbox.put(key, new Response(payload))
      destination.searchParams.set('shared', key.searchParams.get('id') + '.' + key.searchParams.get('created'))
    }
  } catch {
    destination.searchParams.set('share-error', 'storage')
  }
  return Response.redirect(destination, 303)
}
