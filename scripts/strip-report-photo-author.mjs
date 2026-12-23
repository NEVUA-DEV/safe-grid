/**
 * Skrip migrasi satu kali untuk menghapus field `authorId` dari dokumen `/reportPhotos/*`
 * eksisting agar identitas pelapor anonim dan kategori keamanan tidak pernah terekspos ke publik.
 *
 * Cara pakai:
 *   node scripts/strip-report-photo-author.mjs --dry-run
 *   node scripts/strip-report-photo-author.mjs
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  getServiceAccount,
  createGoogleAccessToken,
  fromFirestoreDoc,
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
    console.error('Error: FIREBASE_SERVICE_ACCOUNT_JSON atau pasangan FIREBASE_CLIENT_EMAIL/PRIVATE_KEY/PROJECT_ID belum disetel.')
    process.exit(1)
  }

  const token = await createGoogleAccessToken(sa)
  const baseDocPath = `projects/${sa.project_id}/databases/(default)/documents`
  const apiBase = `https://firestore.googleapis.com/v1/${baseDocPath}`
  let pageToken = ''
  let scanned = 0
  let cleaned = 0

  do {
    const params = new URLSearchParams({ pageSize: '200' })
    if (pageToken) params.set('pageToken', pageToken)
    const res = await fetch(`${apiBase}/reportPhotos?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) throw new Error(`Gagal membaca /reportPhotos: HTTP ${res.status}`)
    const data = await res.json()
    const docs = Array.isArray(data.documents) ? data.documents : []
    const writes = []

    for (const rawDoc of docs) {
      scanned += 1
      const docObj = fromFirestoreDoc(rawDoc)
      if (!docObj || !('authorId' in docObj)) continue
      // Update mask berisi 'authorId' tanpa field-nya di body akan menghapus field tersebut di Firestore.
      writes.push({
        update: {
          name: `${baseDocPath}/reportPhotos/${docObj.id}`,
          fields: {},
        },
        updateMask: { fieldPaths: ['authorId'] },
        currentDocument: { exists: true },
      })
    }

    if (writes.length > 0) {
      if (dryRun) {
        console.log(`[dry-run] Akan membersihkan authorId pada ${writes.length} dokumen reportPhotos...`)
      } else {
        const cRes = await fetch(`${apiBase}:commit`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ writes }),
        })
        if (!cRes.ok) throw new Error(`Gagal commit pembersihan reportPhotos: HTTP ${cRes.status}`)
      }
      cleaned += writes.length
    }

    pageToken = data.nextPageToken || ''
  } while (pageToken)

  console.log(`Selesai (${dryRun ? 'DRY-RUN' : 'LIVE'}): dipindai=${scanned}, dibersihkan=${cleaned}.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
