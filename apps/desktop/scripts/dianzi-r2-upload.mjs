#!/usr/bin/env node
/**
 * Upload a Dianzi Desktop installer to Cloudflare R2 and update `releases/latest.json`.
 *
 * Required environment variables:
 *   R2_ACCOUNT_ID        Cloudflare account ID
 *   R2_ACCESS_KEY_ID     R2 S3 API access key ID
 *   R2_SECRET_ACCESS_KEY R2 S3 API secret access key
 *   R2_BUCKET            R2 bucket name
 *
 * Optional environment variables:
 *   R2_PUBLIC_ORIGIN     Public HTTPS origin (default: https://harness-desktop.dzfile.com)
 *
 * Example:
 *   node apps/desktop/scripts/dianzi-r2-upload.mjs \
 *     --file apps/desktop/.desktop-build/dianzi-local/点子开工-0.3.1-arm64.dmg \
 *     --version 0.3.1 \
 *     --target darwin-arm64 \
 *     --notes "优化体验并修复已知问题"
 */

import { createHash, createHmac } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'

const DEFAULT_PUBLIC_ORIGIN = 'https://harness-desktop.dzfile.com'
const VALID_TARGETS = new Set(['darwin-arm64', 'darwin-x64', 'win32-x64', 'linux-x64'])

function requireEnv(name) {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex')
}

function hmac(key, data) {
  return createHmac('sha256', key).update(data).digest()
}

function encodeR2Key(key) {
  return key.split('/').map(segment => encodeURIComponent(segment)).join('/')
}

/**
 * Execute an AWS SigV4 signed request against Cloudflare R2's S3-compatible endpoint.
 * @param {object} params - Request parameters and credentials.
 * @returns {Promise<Response>} Fetch response.
 */
async function r2Request({ accountId, accessKeyId, secretAccessKey, bucket, method, key, body = Buffer.alloc(0), headers = {} }) {
  const host = `${accountId}.r2.cloudflarestorage.com`
  const canonicalUri = `/${encodeURIComponent(bucket)}/${encodeR2Key(key)}`
  const now = new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)
  const payloadHash = sha256Hex(body)

  const signedHeaderMap = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
  }
  const sortedKeys = Object.keys(signedHeaderMap).sort()
  const canonicalHeaders = sortedKeys.map(k => `${k}:${String(signedHeaderMap[k]).trim()}\n`).join('')
  const signedHeaders = sortedKeys.join(';')
  const canonicalRequest = [method, canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n')

  const credentialScope = `${dateStamp}/auto/s3/aws4_request`
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n')
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp)
  const kRegion = hmac(kDate, 'auto')
  const kService = hmac(kRegion, 's3')
  const kSigning = hmac(kService, 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex')

  const requestHeaders = {
    ...signedHeaderMap,
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  }
  delete requestHeaders.host

  return fetch(`https://${host}${canonicalUri}`, {
    method,
    headers: requestHeaders,
    body: method === 'GET' || method === 'HEAD' ? undefined : body,
  })
}

function contentTypeFor(filename) {
  if (filename.endsWith('.dmg')) return 'application/x-apple-diskimage'
  if (filename.endsWith('.zip')) return 'application/zip'
  if (filename.endsWith('.exe')) return 'application/vnd.microsoft.portable-executable'
  if (filename.endsWith('.AppImage')) return 'application/octet-stream'
  if (filename.endsWith('.json')) return 'application/json; charset=utf-8'
  return 'application/octet-stream'
}

async function main() {
  const { values } = parseArgs({
    options: {
      file: { type: 'string' },
      version: { type: 'string' },
      target: { type: 'string' },
      notes: { type: 'string', default: '' },
      origin: { type: 'string' },
    },
  })

  if (!values.file || !values.version || !values.target) {
    throw new Error('Usage: node apps/desktop/scripts/dianzi-r2-upload.mjs --file <path> --version <semver> --target <darwin-arm64|darwin-x64|win32-x64|linux-x64> [--notes <text>]')
  }
  if (!VALID_TARGETS.has(values.target)) {
    throw new Error(`Invalid --target "${values.target}". Expected one of: ${[...VALID_TARGETS].join(', ')}`)
  }

  const credentials = {
    accountId: requireEnv('R2_ACCOUNT_ID'),
    accessKeyId: requireEnv('R2_ACCESS_KEY_ID'),
    secretAccessKey: requireEnv('R2_SECRET_ACCESS_KEY'),
    bucket: requireEnv('R2_BUCKET'),
  }
  const publicOrigin = new URL(values.origin ?? process.env.R2_PUBLIC_ORIGIN ?? DEFAULT_PUBLIC_ORIGIN).origin
  const fileBuffer = await readFile(values.file)
  const fileName = basename(values.file)
  const artifactKey = `releases/${values.version}/${fileName}`
  const publicDownloadUrl = `${publicOrigin}/${encodeR2Key(artifactKey)}`

  console.log(`Uploading ${fileName} (${(fileBuffer.length / 1024 / 1024).toFixed(2)} MiB) -> r2://${credentials.bucket}/${artifactKey}`)
  const putArtifact = await r2Request({
    ...credentials,
    method: 'PUT',
    key: artifactKey,
    body: fileBuffer,
    headers: {
      'content-type': contentTypeFor(fileName),
      'cache-control': 'public, max-age=31536000, immutable',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    },
  })
  if (!putArtifact.ok) {
    throw new Error(`R2 artifact upload failed (${String(putArtifact.status)} ${putArtifact.statusText}): ${await putArtifact.text()}`)
  }

  // Merge with existing latest.json when uploading multiple platforms for the same version.
  let existingDownloads = {}
  let existingNotes = ''
  const getManifest = await r2Request({ ...credentials, method: 'GET', key: 'releases/latest.json' })
  if (getManifest.ok) {
    try {
      const existing = await getManifest.json()
      if (existing?.version === values.version && existing.downloads && typeof existing.downloads === 'object') {
        existingDownloads = existing.downloads
        if (typeof existing.notes === 'string') existingNotes = existing.notes
      }
    } catch {
      // Ignore malformed previous manifest and replace with fresh JSON.
    }
  }

  const manifest = {
    version: values.version,
    publishedAt: new Date().toISOString(),
    notes: values.notes || existingNotes,
    downloads: {
      ...existingDownloads,
      [values.target]: publicDownloadUrl,
    },
  }
  const manifestBody = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  const putManifest = await r2Request({
    ...credentials,
    method: 'PUT',
    key: 'releases/latest.json',
    body: manifestBody,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-cache, no-store, must-revalidate',
    },
  })
  if (!putManifest.ok) {
    throw new Error(`R2 manifest upload failed (${String(putManifest.status)} ${putManifest.statusText}): ${await putManifest.text()}`)
  }

  console.log(`Uploaded artifact: ${publicDownloadUrl}`)
  console.log(`Updated manifest:  ${publicOrigin}/releases/latest.json`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
