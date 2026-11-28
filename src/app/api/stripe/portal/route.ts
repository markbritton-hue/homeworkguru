import { NextRequest, NextResponse } from "next/server"
import { getStripe } from "@/lib/stripe"
import { adminAuth, adminDb } from "@/lib/firebase-admin"

export async function POST(req: NextRequest) {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "")
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  let uid: string
  try {
    const decoded = await adminAuth.verifyIdToken(token)
    uid = decoded.uid
  } catch {
    return NextResponse.json({ error: "Invalid token" }, { status: 401 })
  }

  const snap = await adminDb.doc(`users/${uid}/meta/subscription`).get()
  const customerId = snap.data()?.stripeCustomerId as string | undefined
  if (!customerId) return NextResponse.json({ error: "No subscription found" }, { status: 404 })

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
  const portalSession = await getStripe().billingPortal.sessions.create({
    customer: customerId,
    return_url: `${appUrl}/profile`,
  })

  return NextResponse.json({ url: portalSession.url })
}
