import { verifyTurnstileToken } from '../shared/turnstileServer.js'
import {
  getFirebaseApiKey,
  getServiceAccount,
  verifyFirebaseIdToken,
  createGoogleAccessToken,
} from '../shared/firebaseServerRest.js'
import { createForumThreadInFirestore, createForumReplyInFirestore } from '../shared/citizenWriteServer.js'

/** @param {{ method?: string, headers?: Record<string, any>, body?: Record<string, any>, ip?: string, env?: Record<string, any>, fetchImpl?: typeof fetch }} opts */
export async function handleForumPost({
  method,
  headers = {},
  body = {},
  ip = '',
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  if (method !== 'POST') {
    return { status: 405, payload: { success: false, error: 'method-not-allowed' } }
  }

  const authHeader = headers?.authorization || headers?.Authorization || ''
  const idToken = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  const apiKey = getFirebaseApiKey(env)
  const authCheck = await verifyFirebaseIdToken(idToken, apiKey, fetchImpl)
  if (!authCheck.ok) {
    return { status: authCheck.status, payload: { success: false, error: authCheck.error } }
  }
  if (authCheck.isAnonymous || !authCheck.email) {
    return { status: 403, payload: { success: false, error: 'google-account-required' } }
  }

  const turnstileRes = await verifyTurnstileToken({
    token: body?.turnstileToken,
    ip,
    env,
    expectedAction: 'forum_post',
    fetchImpl,
  })
  if (!turnstileRes.success) {
    return {
      status: turnstileRes.status,
      payload: { success: false, error: 'turnstile-failed', errors: turnstileRes.errors },
    }
  }

  const sa = getServiceAccount(env)
  if (!sa) {
    return { status: 503, payload: { success: false, error: 'server-firebase-admin-not-configured' } }
  }

  const action = String(body?.action || 'createThread')
  const user = {
    uid: authCheck.uid,
    displayName: body?.authorName || authCheck.displayName || 'Warga Depok',
    photoURL: body?.authorPhoto || '',
  }

  try {
    const accessToken = await createGoogleAccessToken(sa, fetchImpl)
    if (action === 'createReply') {
      const res = await createForumReplyInFirestore({
        projectId: sa.project_id,
        accessToken,
        user,
        threadId: body?.threadId,
        replyData: body?.reply,
        fetchImpl,
      })
      if (!res.ok) {
        return { status: res.status, payload: { success: false, error: res.error, retryAfter: res.retryAfter } }
      }
      return { status: 201, payload: { success: true, id: res.id } }
    }

    if (action === 'createThread') {
      const res = await createForumThreadInFirestore({
        projectId: sa.project_id,
        accessToken,
        user,
        threadData: body?.thread,
        fetchImpl,
      })
      if (!res.ok) {
        return { status: res.status, payload: { success: false, error: res.error, retryAfter: res.retryAfter } }
      }
      return { status: 201, payload: { success: true, id: res.id, hasPhoto: Boolean(res.hasPhoto) } }
    }

    return { status: 400, payload: { success: false, error: 'invalid-action' } }
  } catch (err) {
    console.error('[forum-post] server error:', err)
    return { status: 502, payload: { success: false, error: 'server-write-error' } }
  }
}

export default async function handler(req, res) {
  const ip =
    (typeof req.headers?.['x-forwarded-for'] === 'string' && req.headers['x-forwarded-for'].split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    ''
  const result = await handleForumPost({
    method: req.method,
    headers: req.headers,
    body: req.body,
    ip,
    env: process.env,
  })
  return res.status(result.status).json(result.payload)
}
