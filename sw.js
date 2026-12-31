// Cache only our self-contained page, never authentication pages or unrelated requests.
const root = self.registration.scope
const prefix = 'nienie-' + root + '-'
const revision = '48006e2b0df036'
const version = prefix + revision
const url = new URL('offline.html', root).href
const folder = new URL('toys/', root).href
const marker = 'window.embedded='
const cachedPage = async () => (await caches.open(version)).match(url)
// The single-file page is also a complete texture and mesh store. Decode it
// at most once per worker lifetime, including if connectivity drops
// while the user still has the regular page open.
let pictures
async function unpack() {
  const page = await cachedPage()
  if (!page) throw new Error('No cached page')
  const text = await page.text()
  const begin = text.indexOf(marker) + marker.length
  return JSON.parse(text.slice(begin, text.indexOf('</script>', begin)))
}
async function picture(request, name) {
  try {
    pictures ??= unpack()
    const source = (await pictures)[name]
    if (source && (source.startsWith('data:image/') || source.startsWith('data:application/octet-stream;')))
      return await fetch(source)
  } catch {
    pictures = null
  }
  return fetch(request)
}
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const res = await fetch(url + '?v=' + revision, { cache: 'no-store', redirect: 'error' })
      const html = await res.clone().text()
      if (!res.ok || !html.includes(marker) || !html.includes('"paw.bin":'))
        throw new Error('Offline page unavailable')
      const cache = await caches.open(version)
      await cache.put(url, res)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys.filter((k) => k.startsWith(prefix) && k !== version).map((k) => caches.delete(k)),
      )
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const target = event.request.url.split('?')[0]
  if (target.startsWith(folder) && (event.request.destination === 'image' || target.endsWith('.bin'))) {
    event.respondWith(picture(event.request, target.slice(folder.length)))
  } else if (event.request.mode === 'navigate' && [root, root + 'index.html', url].includes(target)) {
    event.respondWith(fetch(event.request).catch(async () => (await cachedPage()) || Response.error()))
  }
})
