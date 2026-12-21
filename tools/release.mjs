import { readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { extname } from 'node:path'

// A direct Workers upload. Tokens stay with the caller and never enter dist/.
export async function bundle() {
  const manifest = {},
    files = {}
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain; charset=utf-8'
  }
  for (const path of await readdir('dist/site')) {
    const bytes = await readFile('dist/site/' + path)
    const type = mime[extname(path)]
    if (!type) throw Error('Unknown asset ' + path)
    const hash = createHash('sha256').update(bytes).update(type).digest('hex').slice(0, 32)
    manifest['/' + path] = { size: bytes.length, hash }
    files[hash] = { type, content: bytes.toString('base64') }
  }
  return { manifest, files, worker: await readFile('dist/worker.js', 'utf8') }
}
export async function publish(request, account, data, initial) {
  const root = '/accounts/' + account + '/workers',
    path = root + '/scripts/clacraft'
  const session = await request({
    method: 'POST',
    path: path + '/assets-upload-session',
    body: { manifest: data.manifest }
  })
  const { buckets, jwt } = session.result
  let token = buckets.length ? null : jwt
  for (const bucket of buckets) {
    const form = new FormData()
    for (const hash of bucket) {
      const f = data.files[hash]
      form.append(hash, new Blob([f.content], { type: f.type }), hash)
    }
    const upload = await request({
      method: 'POST',
      path: root + '/assets/upload',
      query: { base64: true },
      headers: { Authorization: 'Bearer ' + jwt },
      body: form
    })
    if (upload.result?.jwt) token = upload.result.jwt
  }
  if (!token) throw Error('Incomplete asset upload')
  const headers =
    '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n  Cache-Control: no-cache\n'
  const metadata = {
    main_module: 'worker.js',
    compatibility_date: '2026-12-16',
    keep_bindings: ['secret_text', 'plain_text', 'service'],
    bindings: [{type:'assets',name:'ASSETS'}, { type: 'durable_object_namespace', name: 'VALLEYS', class_name: 'Valley' }],
    assets: { jwt: token, config: { html_handling: 'auto-trailing-slash', _headers: headers, run_worker_first: ['/api', '/api/*', '/', '/index', '/index.html'] } },
    observability: {
      enabled: true,
      head_sampling_rate: 0.02,
      redact_query_string: true,
      traces: { enabled: true, head_sampling_rate: 0.01 }
    }
  }
  if (initial) metadata.migrations = { new_tag: 'v1', new_sqlite_classes: ['Valley'] }
  const form = new FormData()
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }))
  form.append('worker.js', new Blob([data.worker], { type: 'application/javascript+module' }), 'worker.js')
  const { result } = await request({ method: 'PUT', path, body: form })
  return {
    id: result.id,
    etag: result.etag,
    tag: result.migration_tag,
    version: result.deployment_id,
    uploaded: buckets.flat().length
  }
}

if (process.argv[1]?.endsWith('/release.mjs') && process.argv.includes('--deploy')) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env
  if (!account || !token) throw Error('Provide CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN')
  const request = async ({ method, path, query = {}, headers = {}, body }) => {
    const json = body && !(body instanceof FormData)
    const result = await fetch(
      'https://api.cloudflare.com/client/v4' + path + '?' + new URLSearchParams(query),
      {
        method,
        headers: {
          Authorization: 'Bearer ' + token,
          ...(json ? { 'content-type': 'application/json' } : {}),
          ...headers
        },
        body: json ? JSON.stringify(body) : body
      }
    )
    const response = await result.json()
    if (!result.ok || !response.success)
      throw Error(method + ' ' + path + ' ' + JSON.stringify(response.errors))
    return response
  }
  const initial = process.argv.includes('--initial')
  console.log(await publish(request, account, await bundle(), initial))
  if (initial)
    await request({
      method: 'POST',
      path: '/accounts/' + account + '/workers/scripts/clacraft/subdomain',
      body: { enabled: true, previews_enabled: false }
    })
}
