/**
 * Inisialisasi Firebase (Auth & Firestore).
 * Jika variabel VITE_FIREBASE_* belum diisi, `firebaseEnabled = false`
 * dan aplikasi otomatis memakai MODE DEMO (src/lib/localDb.js).
 */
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
export const auth = firebaseEnabled ? getAuth(app) : null
export const db = firebaseEnabled ? getFirestore(app) : null
export const googleProvider = firebaseEnabled ? new GoogleAuthProvider() : null

if (googleProvider) googleProvider.setCustomParameters({ prompt: 'select_account' })
