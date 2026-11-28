import { adminDb } from "@/lib/firebase-admin"
import { PLANS, type PlanKey } from "@/lib/stripe"

function monthKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
}

export async function getUserPlan(uid: string): Promise<PlanKey> {
  const snap = await adminDb.doc(`users/${uid}/meta/subscription`).get()
  if (!snap.exists) return "free"
  return (snap.data()?.plan as PlanKey) ?? "free"
}

export async function getUsageThisMonth(uid: string): Promise<number> {
  const snap = await adminDb.doc(`users/${uid}/usage/${monthKey()}`).get()
  if (!snap.exists) return 0
  return (snap.data()?.count as number) ?? 0
}

export async function checkUsage(uid: string): Promise<{
  allowed: boolean
  used: number
  limit: number | null
  plan: PlanKey
}> {
  const [plan, used] = await Promise.all([getUserPlan(uid), getUsageThisMonth(uid)])
  const { limit } = PLANS[plan]
  return { allowed: limit === null || used < limit, used, limit, plan }
}

export async function incrementUsage(uid: string, count: number): Promise<void> {
  const ref = adminDb.doc(`users/${uid}/usage/${monthKey()}`)
  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const current = snap.exists ? ((snap.data()?.count as number) ?? 0) : 0
    tx.set(ref, { count: current + count }, { merge: true })
  })
}
