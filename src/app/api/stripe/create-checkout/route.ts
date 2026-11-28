import { NextRequest, NextResponse } from "next/server"
import { getStripe, PLANS, type PlanKey } from "@/lib/stripe"
import { adminAuth, adminDb } from "@/lib/firebase-admin"

export async function POST(req: NextRequest) {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "")
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  let uid: string
  let email: string | undefined
  try {
    const decoded = await adminAuth.verifyIdToken(token)
    uid = decoded.uid
    email = decoded.email
  } catch {
    return NextResponse.json({ error: "Invalid token" }, { status: 401 })
  }

  const { planKey } = (await req.json()) as { planKey: PlanKey }
  const plan = PLANS[planKey]
  if (!plan || !plan.priceId) {
    return NextResponse.json({ error: "Invalid plan" }, { status: 400 })
  }

  // Reuse existing Stripe customer if available
  const subSnap = await adminDb.doc(`users/${uid}/meta/subscription`).get()
  const existingCustomerId = subSnap.exists ? (subSnap.data()?.stripeCustomerId as string | undefined) : undefined

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: plan.priceId, quantity: 1 }],
    customer: existingCustomerId,
    customer_email: existingCustomerId ? undefined : email,
    success_url: `${appUrl}/pricing?success=true`,
    cancel_url: `${appUrl}/pricing`,
    metadata: { uid, planKey },
    subscription_data: { metadata: { uid, planKey } },
  })

  return NextResponse.json({ url: session.url })
}
