/**
 * Skrip migrasi satu kali untuk mengisi field `geohash` (presisi 9)
 * pada dokumen `/reports` eksisting di Cloud Firestore.
 *
 * Cara pakai:
 *   node scripts/migrate-geohash.mjs --dry-run
 *   node scripts/migrate-geohash.mjs
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { geohashForLocation } from 'geofire-common'
import {
  getServiceAccount,
  createGoogleAccessToken,
  fromFirestoreDoc,
  toFirestoreValue,
} from '../shared/firebaseServerRest.js'

function loadLocalEnvFiles() {
  for (const fname of ['.env.local', '.env']) {
    const filePath = resolve(process.cwd(), fname)
    if (!existsSync(filePath)) continue
    for (const rawLine of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const eq = line.indexOf('=')
      if (eq <= 0) continue
      const key = line.slice(0, eq).trim()
      let val = line.slice(eq + 1).trim()
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1)
      }
      if (val !== '' && !process.env[key]) {
        process.env[key] = val
      }
    }
  }
}

loadLocalEnvFiles()

const dryRun = process.argv.includes('--dry-run')

async function main() {
  const sa = getServiceAccount(process.env)
  if (!sa) {
    console.error('Error: FIREBASE_SERVICE_ACCOUNT_JSON belum disetel pada environment.')
    process.exit(1)
  }

  const token = await createGoogleAccessToken(sa)
  const baseDocPath = `projects/${sa.project_id}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
  let pageToken = ''
  let scanned = 0
  let updated = 0

  do {
    const params = new URLSearchParams({ pageSize: '200' })
    if (pageToken) params.set('pageToken', pageToken)
    const res = await fetch(`${apiBase}/reports?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) throw new Error(`Gagal membaca /reports: HTTP ${res.status}`)
    const data = await res.json()
    const docs = Array.isArray(data.documents) ? data.documents : []
    const writes = []

    for (const rawDoc of docs) {
      scanned += 1
      const docObj = fromFirestoreDoc(rawDoc)
      if (!docObj || docObj.geohash) continue
      if (
        typeof docObj.lat !== 'number' ||
        typeof docObj.lng !== 'number' ||
        !Number.isFinite(docObj.lat) ||
        !Number.isFinite(docObj.lng) ||
        docObj.lat < -90 ||
        docObj.lat > 90 ||
        docObj.lng < -180 ||
        docObj.lng > 180
      ) {
        continue
      }
      const gh = geohashForLocation([docObj.lat, docObj.lng], 9)
      writes.push({
        update: {
          name: `${baseDocPath}/reports/${docObj.id}`,
          fields: { geohash: toFirestoreValue(gh) },
        },
        updateMask: { fieldPaths: ['geohash'] },
        currentDocument: { exists: true },
      })
    }

    if (writes.length > 0) {
      if (dryRun) {
        console.log(`[dry-run] Akan memperbarui ${writes.length} dokumen...`)
      } else {
        const cRes = await fetch(`${apiBase}:commit`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ writes }),
        })
        if (!cRes.ok) throw new Error(`Gagal commit batch geohash: HTTP ${cRes.status}`)
      }
      updated += writes.length
    }

    pageToken = data.nextPageToken || ''
  } while (pageToken)

  console.log(`Selesai (${dryRun ? 'DRY-RUN' : 'LIVE'}): dipindai=${scanned}, diperbarui=${updated}.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
