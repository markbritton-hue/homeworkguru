import Stripe from "stripe"

let _stripe: Stripe | null = null
export function getStripe(): Stripe {
  if (!_stripe) {
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: "2026-11-18.endive" })
  }
  return _stripe
}
export { type Stripe }

export const PLANS = {
  free:      { name: "Free",      limit: 5,    price: 0,     priceId: null },
  student:   { name: "Student",   limit: 30,   price: 4.99,  priceId: process.env.STRIPE_PRICE_STUDENT ?? null },
  scholar:   { name: "Scholar",   limit: 100,  price: 9.99,  priceId: process.env.STRIPE_PRICE_SCHOLAR ?? null },
  unlimited: { name: "Unlimited", limit: null, price: 14.99, priceId: process.env.STRIPE_PRICE_UNLIMITED ?? null },
} as const

export type PlanKey = keyof typeof PLANS
