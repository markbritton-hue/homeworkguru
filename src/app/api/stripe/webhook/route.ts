import { NextRequest, NextResponse } from "next/server"
import { getStripe } from "@/lib/stripe"
import { adminDb } from "@/lib/firebase-admin"
import type Stripe from "stripe"

export async function POST(req: NextRequest) {
  const body = await req.text()
  const sig = req.headers.get("stripe-signature")

  if (!sig) return NextResponse.json({ error: "Missing signature" }, { status: 400 })

  let event: Stripe.Event
  try {
    event = getStripe().webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET!)
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 })
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session
      const { uid, planKey } = session.metadata ?? {}
      if (!uid || !planKey) break
      await adminDb.doc(`users/${uid}/meta/subscription`).set(
        { plan: planKey, stripeCustomerId: session.customer, stripeSubscriptionId: session.subscription },
        { merge: true }
      )
      break
    }
    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription
      const { uid, planKey } = sub.metadata ?? {}
      if (!uid) break
      const isActive = ["active", "trialing"].includes(sub.status)
      await adminDb.doc(`users/${uid}/meta/subscription`).set(
        {
          plan: isActive ? (planKey ?? "free") : "free",
          stripeSubscriptionId: sub.id,
          currentPeriodEnd: (sub as unknown as { current_period_end?: number }).current_period_end ?? null,
        },
        { merge: true }
      )
      break
    }
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription
      const { uid } = sub.metadata ?? {}
      if (!uid) break
      await adminDb.doc(`users/${uid}/meta/subscription`).set({ plan: "free" }, { merge: true })
      break
    }
  }

  return NextResponse.json({ received: true })
}
