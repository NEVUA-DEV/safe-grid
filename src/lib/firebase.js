import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const firebaseEnabled = Boolean(config.apiKey && config.projectId && config.appId)

export const app = firebaseEnabled ? initializeApp(config) : null
export const auth = app ? getAuth(app) : null
export const db = app ? getFirestore(app) : null
export const googleProvider = app ? new GoogleAuthProvider() : null

if (googleProvider) googleProvider.setCustomParameters({ prompt: 'select_account' })

/**
 * Inisialisasi Firebase App Check secara lazy & graceful apabila
 * `VITE_RECAPTCHA_V3_SITE_KEY` dipasang di environment Vercel.
 * @type {Promise<any>}
 */
export let appCheckReady = Promise.resolve(null)

const recaptchaV3Key = import.meta.env.VITE_RECAPTCHA_V3_SITE_KEY || ''

if (app && typeof window !== 'undefined' && recaptchaV3Key) {
  if (import.meta.env.DEV && import.meta.env.VITE_APP_CHECK_DEBUG_TOKEN) {
    window.FIREBASE_APPCHECK_DEBUG_TOKEN =
      import.meta.env.VITE_APP_CHECK_DEBUG_TOKEN === 'true' ? true : import.meta.env.VITE_APP_CHECK_DEBUG_TOKEN
  }
  appCheckReady = import('firebase/app-check')
    .then(({ initializeAppCheck, ReCaptchaV3Provider }) =>
      initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(recaptchaV3Key),
        isTokenAutoRefreshEnabled: true,
      }),
    )
    .catch((err) => {
      console.warn('[app-check] gagal inisialisasi:', err?.message || err)
      return null
    })
}
