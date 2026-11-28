import { getApps, initializeApp, cert, type App } from "firebase-admin/app"
import { getAuth } from "firebase-admin/auth"
import { getFirestore } from "firebase-admin/firestore"

function adminApp(): App {
  if (getApps().length) return getApps()[0]!
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_KEY is not set")
  const serviceAccount = JSON.parse(raw)
  // Some hosting providers escape newlines — fix them
  if (serviceAccount.private_key) {
    serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, "\n")
  }
  return initializeApp({ credential: cert(serviceAccount) })
}

export function getAdminAuth() {
  return getAuth(adminApp())
}

export function getAdminDb() {
  return getFirestore(adminApp())
}

// Proxy objects — property access is deferred to call time, not module load time.
// This avoids the "FIREBASE_SERVICE_ACCOUNT_KEY is not set" crash during Next.js
// static page collection at build time (when env vars may not be present).
export const adminAuth = new Proxy({} as ReturnType<typeof getAdminAuth>, {
  get(_target, prop) {
    return getAdminAuth()[prop as keyof ReturnType<typeof getAdminAuth>]
  },
})

export const adminDb = new Proxy({} as ReturnType<typeof getAdminDb>, {
  get(_target, prop) {
    return getAdminDb()[prop as keyof ReturnType<typeof getAdminDb>]
  },
})
