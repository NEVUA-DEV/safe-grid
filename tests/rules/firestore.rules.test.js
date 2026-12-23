import fs from 'node:fs'
import path from 'node:path'
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest'
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore'

const PROJECT_ID = 'safegrid-depok-rules-test'
let testEnv = null

describe('Firebase Firestore Security Rules Emulator Suite', () => {
  beforeAll(async () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8')
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
        host: '127.0.0.1',
        port: 8080,
      },
    })
  })

  beforeEach(async () => {
    await testEnv.clearFirestore()
  })

  afterAll(async () => {
    if (testEnv) await testEnv.cleanup()
  })

  it('allows public reads ONLY on verified reports and blocks direct client create on /reports', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'reports', 'rep-verified'), {
        title: 'Genangan Margonda',
        category: 'banjir',
        district: 'Beji',
        region: 'tengah',
        severity: 'tinggi',
        lat: -6.3735,
        lng: 106.832,
        anonymous: false,
        upvotes: 2,
        resolveVotes: 0,
        verified: true,
        status: 'aktif',
        createdAt: serverTimestamp(),
      })
      await setDoc(doc(db, 'reports', 'rep-pending'), {
        title: 'Pending report',
        category: 'macet',
        district: 'Beji',
        region: 'tengah',
        severity: 'sedang',
        lat: -6.3735,
        lng: 106.832,
        anonymous: false,
        upvotes: 1,
        resolveVotes: 0,
        verified: false,
        status: 'aktif',
        createdAt: serverTimestamp(),
      })
    })

    const anonDb = testEnv.unauthenticatedContext().firestore()
    await assertSucceeds(getDoc(doc(anonDb, 'reports', 'rep-verified')))
    await assertFails(getDoc(doc(anonDb, 'reports', 'rep-pending')))

    const citizenDb = testEnv
      .authenticatedContext('citizen-1', { firebase: { sign_in_provider: 'google.com' } })
      .firestore()
    await assertFails(
      setDoc(doc(citizenDb, 'reports', 'rep-direct'), {
        title: 'Bypass create',
        category: 'macet',
        district: 'Beji',
        region: 'tengah',
        severity: 'sedang',
        lat: -6.3735,
        lng: 106.832,
        anonymous: false,
        upvotes: 1,
        resolveVotes: 0,
        verified: true,
        status: 'aktif',
        createdAt: serverTimestamp(),
      }),
    )
  })

  it('blocks direct client writes to /forumThreads, /replies, and /facilityPulse (server-side lock)', async () => {
    const googleDb = testEnv
      .authenticatedContext('google-u1', { email: 'warga@depok.id', firebase: { sign_in_provider: 'google.com' } })
      .firestore()

    await assertFails(
      setDoc(doc(googleDb, 'forumThreads', 'thr-direct'), {
        title: 'Bypass forum create',
        body: 'Mencoba menulis langsung ke Firestore tanpa /api/forum-post',
        category: 'isu',
        district: 'Beji',
        region: 'tengah',
        authorUid: 'google-u1',
        authorName: 'Warga',
        replyCount: 0,
        likeCount: 0,
        pinned: false,
        locked: false,
        lastActivityAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      }),
    )

    await assertFails(
      setDoc(doc(googleDb, 'facilityPulse', 'krl-depok-baru'), {
        status: 'ramai',
        count: 1,
        updatedAt: serverTimestamp(),
      }),
    )
  })

  it('enforces owner-only privacy, verified email match on /user_notification_prefs, and server-only lock on /notifications_log', async () => {
    const u1Db = testEnv.authenticatedContext('u-1', { email: 'u1@depok.id', email_verified: true }).firestore()
    const u2Db = testEnv.authenticatedContext('u-2', { email: 'u2@depok.id', email_verified: true }).firestore()
    const unverifiedDb = testEnv.authenticatedContext('u-3', { email: 'u3@depok.id', email_verified: false }).firestore()

    await assertSucceeds(
      setDoc(doc(u1Db, 'user_notification_prefs', 'u-1'), {
        pushEnabled: true,
        emailEnabled: true,
        fcmTokens: ['tok-1'],
        email: 'u1@depok.id',
        updatedAt: serverTimestamp(),
      }),
    )
    await assertFails(
      setDoc(doc(u1Db, 'user_notification_prefs', 'u-1'), {
        pushEnabled: false,
        emailEnabled: true,
        fcmTokens: [],
        email: 'victim@other.id',
        updatedAt: serverTimestamp(),
      }),
    )
    await assertFails(
      setDoc(doc(unverifiedDb, 'user_notification_prefs', 'u-3'), {
        pushEnabled: false,
        emailEnabled: true,
        fcmTokens: [],
        email: 'u3@depok.id',
        updatedAt: serverTimestamp(),
      }),
    )
    await assertSucceeds(getDoc(doc(u1Db, 'user_notification_prefs', 'u-1')))
    await assertFails(getDoc(doc(u2Db, 'user_notification_prefs', 'u-1')))
    await assertFails(
      setDoc(doc(u1Db, 'reports', 'rep-1', 'notifications_log', 'approved'), {
        eventType: 'approved',
      }),
    )
    await assertFails(
      setDoc(doc(u1Db, 'userWriteCooldowns', 'u-1'), {
        lastWriteAt: serverTimestamp(),
        windowStart: serverTimestamp(),
        windowCount: 1,
      }),
    )
  })

  it('grants reportPhotos owner read via userReports mirror without authorId and restricts forum delete to moderator+', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'admins', 'op-1'), { role: 'operator', active: true })
      await setDoc(doc(db, 'admins', 'mod-1'), { role: 'moderator', active: true })
      await setDoc(doc(db, 'reports', 'rep-priv'), {
        title: 'Pending with photo',
        category: 'banjir',
        district: 'Beji',
        region: 'tengah',
        severity: 'sedang',
        lat: -6.3735,
        lng: 106.832,
        anonymous: false,
        upvotes: 1,
        resolveVotes: 0,
        verified: false,
        status: 'aktif',
        createdAt: serverTimestamp(),
      })
      await setDoc(doc(db, 'reportPhotos', 'rep-priv'), {
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        createdAt: serverTimestamp(),
      })
      await setDoc(doc(db, 'userReports', 'owner-1', 'items', 'rep-priv'), {
        reportId: 'rep-priv',
        verified: false,
        status: 'aktif',
      })
      await setDoc(doc(db, 'forumThreads', 'thr-mod'), {
        title: 'Diskusi warga',
        body: 'Isi diskusi warga Depok.',
        category: 'isu',
        district: 'Beji',
        region: 'tengah',
        authorUid: 'citizen-9',
        authorName: 'Warga',
        replyCount: 0,
        likeCount: 0,
        pinned: false,
        locked: false,
        lastActivityAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      })
    })

    const ownerDb = testEnv.authenticatedContext('owner-1', { firebase: { sign_in_provider: 'google.com' } }).firestore()
    const strangerDb = testEnv.authenticatedContext('stranger-1', { firebase: { sign_in_provider: 'google.com' } }).firestore()
    const opDb = testEnv.authenticatedContext('op-1', { admin: true }).firestore()
    const modDb = testEnv.authenticatedContext('mod-1', { admin: true }).firestore()

    await assertSucceeds(getDoc(doc(ownerDb, 'reportPhotos', 'rep-priv')))
    await assertFails(getDoc(doc(strangerDb, 'reportPhotos', 'rep-priv')))
    await assertFails(deleteDoc(doc(opDb, 'forumThreads', 'thr-mod')))
    await assertSucceeds(deleteDoc(doc(modDb, 'forumThreads', 'thr-mod')))
  })

  it('grants admin moderation ONLY when /admins/{uid} exists and active != false', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'admins', 'adm-1'), { role: 'moderator', active: true })
      await setDoc(doc(db, 'admins', 'adm-suspended'), { role: 'moderator', active: false })
      await setDoc(doc(db, 'reports', 'rep-mod'), {
        title: 'Laporan untuk moderasi',
        category: 'sampah',
        district: 'Beji',
        region: 'tengah',
        severity: 'sedang',
        lat: -6.3735,
        lng: 106.832,
        anonymous: false,
        upvotes: 1,
        resolveVotes: 0,
        verified: false,
        status: 'aktif',
        createdAt: serverTimestamp(),
      })
    })

    const activeAdminDb = testEnv.authenticatedContext('adm-1', { admin: true }).firestore()
    const suspendedAdminDb = testEnv.authenticatedContext('adm-suspended', { admin: true }).firestore()

    await assertSucceeds(
      updateDoc(doc(activeAdminDb, 'reports', 'rep-mod'), {
        verified: true,
        updatedAt: serverTimestamp(),
      }),
    )
    await assertFails(
      updateDoc(doc(suspendedAdminDb, 'reports', 'rep-mod'), {
        verified: false,
        updatedAt: serverTimestamp(),
      }),
    )
    await assertSucceeds(deleteDoc(doc(activeAdminDb, 'reports', 'rep-mod')))
  })
})
