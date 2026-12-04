import { setTimeout as wait } from 'node:timers/promises'
import { advancedLayout } from '../src/advancedLayout.ts'

const maxBytes = 3_800_000
const unavailable = 'Advanced Scan is not configured. You can still scan offline.'

function config() {
  const key = process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY?.trim()
  const url = process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT?.trim()
  if (!key || !url) return
  try {
    const endpoint = new URL(url)
    if (endpoint.protocol === 'https:' && !endpoint.username && !endpoint.password &&
      /\.(cognitiveservices|api\.cognitive)\.azure\.com$/i.test(endpoint.hostname)) return { endpoint, key }
  } catch { /* The service stays unavailable until the endpoint is valid. */ }
}

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

export function GET() {
  return reply({ available: Boolean(config()) })
}

export async function POST(request: Request) {
  const setup = config()
  if (!setup) return reply({ error: unavailable }, 503)
  const origin = request.headers.get('origin')
  if (request.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== new URL(request.url).origin)) {
    return reply({ error: 'Open Snapstack to use Advanced Scan.' }, 403)
  }
  if (request.headers.get('content-type') !== 'image/jpeg') {
    return reply({ error: 'Advanced Scan expects a photo.' }, 415)
  }
  if (Number(request.headers.get('content-length')) > maxBytes) return reply({ error: 'This photo is too large.' }, 413)

  const { endpoint, key } = setup
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(43_000)])
  const headers = { 'Ocp-Apim-Subscription-Key': key }
  const route = '/documentintelligence/documentModels/prebuilt-layout'
  const analyze = new URL(route + ':analyze?api-version=2024-11-30&stringIndexType=utf16CodeUnit', endpoint)
  try {
    const image = new Uint8Array(await request.arrayBuffer())
    if (image.byteLength > maxBytes) return reply({ error: 'This photo is too large.' }, 413)
    if (image[0] !== 255 || image[1] !== 216 || image[2] !== 255) return reply({ error: 'This photo could not be opened.' }, 400)
    const started = await fetch(analyze, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/octet-stream' }, body: image, signal, redirect: 'error',
    })
    if (started.status === 429) return reply({ error: 'Advanced Scan is busy. Try again in a moment.' }, 429)
    const location = started.headers.get('Operation-Location')
    if (started.status !== 202 || !location) return reply({ error: 'Advanced Scan could not start. Try again or use offline scan.' }, 502)
    const operation = new URL(location, endpoint)
    if (operation.origin !== endpoint.origin || !operation.pathname.startsWith(route + '/analyzeResults/')) {
      return reply({ error: 'Advanced Scan could not open the result.' }, 502)
    }
    let delay = 2_000
    while (!signal.aborted) {
      await wait(delay, undefined, { signal })
      const response = await fetch(operation, { headers, signal, redirect: 'error' })
      if (response.status === 429 || response.status === 503) {
        const retry = Number(response.headers.get('retry-after'))
        delay = Number.isFinite(retry) && retry > 0 ? Math.min(retry * 1_000, 15_000) : 4_000
        continue
      }
      if (!response.ok) break
      const result = await response.json()
      if (result.status === 'succeeded' && result.analyzeResult) return reply({ parts: advancedLayout(result.analyzeResult) })
      if (result.status !== 'running' && result.status !== 'notStarted') break
      delay = 2_000
    }
    return reply({ error: 'Advanced Scan could not read this photo. Your offline result is still available.' }, 502)
  } catch {
    return signal.aborted
      ? reply({ error: 'Advanced Scan timed out. Try again or keep your offline result.' }, 504)
      : reply({ error: 'Advanced Scan is unavailable right now. Your offline result is still available.' }, 502)
  }
}
