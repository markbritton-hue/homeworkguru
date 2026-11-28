"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { useAuth } from "@/contexts/AuthContext"
import { doc, getDoc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import type { PlanKey, UserSubscription } from "@/types"
import { Suspense } from "react"

const PLAN_CONFIG: Array<{
  key: PlanKey
  name: string
  price: number
  limit: number | null
  highlight?: boolean
  description: string
  features: string[]
}> = [
  {
    key: "free",
    name: "Free",
    price: 0,
    limit: 5,
    description: "Try out the guru",
    features: ["5 problems per month", "Full Socratic tutoring", "Worked solutions", "Progress tracking"],
  },
  {
    key: "student",
    name: "Student",
    price: 4.99,
    limit: 30,
    description: "One or two subjects",
    features: ["30 problems per month", "Full Socratic tutoring", "Worked solutions", "Progress tracking", "Learning profile"],
  },
  {
    key: "scholar",
    name: "Scholar",
    price: 9.99,
    limit: 100,
    highlight: true,
    description: "Most popular",
    features: ["100 problems per month", "Full Socratic tutoring", "Worked solutions", "Progress tracking", "Learning profile", "Priority support"],
  },
  {
    key: "unlimited",
    name: "Unlimited",
    price: 14.99,
    limit: null,
    description: "Heavy users",
    features: ["Unlimited problems", "Full Socratic tutoring", "Worked solutions", "Progress tracking", "Learning profile", "Priority support"],
  },
]

function PricingInner() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [subscription, setSubscription] = useState<UserSubscription | null>(null)
  const [usageCount, setUsageCount] = useState(0)
  const [loadingPlan, setLoadingPlan] = useState(true)
  const [checkoutLoading, setCheckoutLoading] = useState<PlanKey | null>(null)
  const [portalLoading, setPortalLoading] = useState(false)
  const [successBanner, setSuccessBanner] = useState(searchParams.get("success") === "true")

  useEffect(() => {
    if (authLoading) return
    if (!user || user.isAnonymous) { setLoadingPlan(false); return }

    const monthKey = (() => {
      const now = new Date()
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
    })()

    Promise.all([
      getDoc(doc(db, "users", user.uid, "meta", "subscription")),
      getDoc(doc(db, "users", user.uid, "usage", monthKey)),
    ]).then(([subSnap, usageSnap]) => {
      setSubscription(subSnap.exists() ? (subSnap.data() as UserSubscription) : { plan: "free" })
      setUsageCount(usageSnap.exists() ? ((usageSnap.data()?.count as number) ?? 0) : 0)
    }).finally(() => setLoadingPlan(false))
  }, [user, authLoading])

  const currentPlan = subscription?.plan ?? "free"

  const handleUpgrade = async (planKey: PlanKey) => {
    if (!user || user.isAnonymous) { router.push("/login?mode=signup"); return }
    if (planKey === "free") return
    setCheckoutLoading(planKey)
    try {
      const token = await user.getIdToken()
      const res = await fetch("/api/stripe/create-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ planKey }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      window.location.href = data.url
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong")
      setCheckoutLoading(null)
    }
  }

  const handlePortal = async () => {
    if (!user) return
    setPortalLoading(true)
    try {
      const token = await user.getIdToken()
      const res = await fetch("/api/stripe/portal", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      window.location.href = data.url
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong")
      setPortalLoading(false)
    }
  }

  const currentConfig = PLAN_CONFIG.find((p) => p.key === currentPlan)
  const usageLimit = currentConfig?.limit ?? 5
  const usagePct = usageLimit ? Math.min((usageCount / usageLimit) * 100, 100) : 0

  return (
    <main
      className="min-h-screen px-4 py-10"
      style={{ background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)" }}
    >
      <div className="max-w-4xl mx-auto">

        {/* Back */}
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold mb-8 transition-all hover:-translate-y-0.5"
          style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.15)", color: "rgba(255,255,255,0.7)" }}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back
        </Link>

        {/* Success banner */}
        {successBanner && (
          <div
            className="mb-8 rounded-2xl px-5 py-4 flex items-center justify-between gap-3"
            style={{ background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.4)" }}
          >
            <div>
              <p className="font-bold" style={{ color: "#10b981" }}>🎉 You&apos;re all set!</p>
              <p className="text-sm mt-0.5" style={{ color: "rgba(255,255,255,0.6)" }}>
                Your subscription is active. Enjoy unlimited learning.
              </p>
            </div>
            <button onClick={() => setSuccessBanner(false)} style={{ color: "rgba(255,255,255,0.4)" }}>✕</button>
          </div>
        )}

        {/* Header */}
        <div className="text-center mb-12">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/Gurulogo.png" alt="Guru" className="mx-auto mb-4" style={{ height: "80px", objectFit: "contain" }} />
          <h1
            className="text-4xl font-black mb-3"
            style={{ background: "linear-gradient(135deg, #60a5fa, #818cf8)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}
          >
            Simple pricing
          </h1>
          <p className="text-base" style={{ color: "rgba(255,255,255,0.6)" }}>
            Learn the process, not just the answer.
          </p>
        </div>

        {/* Current plan usage bar (logged-in users only) */}
        {user && !user.isAnonymous && !loadingPlan && (
          <div
            className="mb-8 rounded-2xl p-5"
            style={{ background: "rgba(15,30,60,0.85)", border: "1px solid rgba(96,165,250,0.2)" }}
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-sm font-bold" style={{ color: "var(--text)" }}>
                  Current plan:{" "}
                  <span style={{ color: "#60a5fa" }}>{currentConfig?.name ?? "Free"}</span>
                </p>
                <p className="text-xs mt-0.5" style={{ color: "rgba(255,255,255,0.4)" }}>
                  {currentPlan === "unlimited"
                    ? "Unlimited problems this month"
                    : `${usageCount} of ${usageLimit} problems used this month`}
                </p>
              </div>
              {subscription?.stripeCustomerId && (
                <button
                  onClick={handlePortal}
                  disabled={portalLoading}
                  className="text-xs px-4 py-2 rounded-full font-semibold transition-all hover:-translate-y-0.5 disabled:opacity-50"
                  style={{ background: "rgba(96,165,250,0.15)", border: "1px solid rgba(96,165,250,0.35)", color: "#93c5fd" }}
                >
                  {portalLoading ? "Loading…" : "Manage subscription"}
                </button>
              )}
            </div>
            {currentPlan !== "unlimited" && (
              <div className="rounded-full h-2" style={{ background: "rgba(255,255,255,0.08)" }}>
                <div
                  className="h-2 rounded-full transition-all"
                  style={{
                    width: `${usagePct}%`,
                    background: usagePct >= 90
                      ? "linear-gradient(90deg, #f87171, #ef4444)"
                      : "linear-gradient(90deg, #60a5fa, #818cf8)",
                    boxShadow: usagePct >= 90 ? "0 0 8px rgba(239,68,68,0.5)" : "0 0 8px rgba(96,165,250,0.4)",
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Plan cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-12">
          {PLAN_CONFIG.map((plan) => {
            const isCurrent = currentPlan === plan.key
            const isLoading = checkoutLoading === plan.key

            return (
              <div
                key={plan.key}
                className="rounded-2xl overflow-hidden flex flex-col"
                style={{
                  background: plan.highlight
                    ? "linear-gradient(160deg, rgba(96,165,250,0.12), rgba(129,140,248,0.12))"
                    : "rgba(15,30,60,0.85)",
                  border: plan.highlight
                    ? "1px solid rgba(96,165,250,0.5)"
                    : isCurrent
                    ? "1px solid rgba(16,185,129,0.4)"
                    : "1px solid rgba(96,165,250,0.15)",
                  boxShadow: plan.highlight ? "0 0 32px rgba(96,165,250,0.15)" : undefined,
                }}
              >
                {/* Badge */}
                {(plan.highlight || isCurrent) && (
                  <div
                    className="text-xs font-bold text-center py-1.5"
                    style={{
                      background: isCurrent ? "rgba(16,185,129,0.2)" : "rgba(96,165,250,0.2)",
                      color: isCurrent ? "#10b981" : "#93c5fd",
                      borderBottom: `1px solid ${isCurrent ? "rgba(16,185,129,0.3)" : "rgba(96,165,250,0.3)"}`,
                    }}
                  >
                    {isCurrent ? "✓ Your current plan" : "Most popular"}
                  </div>
                )}

                <div className="p-5 flex flex-col flex-1">
                  <div className="mb-4">
                    <h2 className="text-base font-black mb-0.5" style={{ color: "var(--text)" }}>{plan.name}</h2>
                    <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>{plan.description}</p>
                  </div>

                  <div className="mb-5">
                    {plan.price === 0 ? (
                      <p className="text-3xl font-black" style={{ color: "var(--text)" }}>Free</p>
                    ) : (
                      <p className="text-3xl font-black" style={{ color: "var(--text)" }}>
                        ${plan.price}
                        <span className="text-sm font-normal" style={{ color: "rgba(255,255,255,0.4)" }}>/mo</span>
                      </p>
                    )}
                    <p className="text-xs mt-1" style={{ color: "rgba(255,255,255,0.5)" }}>
                      {plan.limit === null ? "Unlimited problems" : `${plan.limit} problems / month`}
                    </p>
                  </div>

                  <ul className="space-y-2 mb-6 flex-1">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-center gap-2">
                        <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"
                          style={{ color: plan.highlight ? "#60a5fa" : "#10b981" }}>
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                        </svg>
                        <span className="text-xs" style={{ color: "rgba(255,255,255,0.65)" }}>{f}</span>
                      </li>
                    ))}
                  </ul>

                  {plan.key === "free" ? (
                    <Link
                      href={user ? "/" : "/login"}
                      className="block text-center py-2.5 rounded-xl text-sm font-bold transition-all hover:-translate-y-0.5"
                      style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)", color: "rgba(255,255,255,0.7)" }}
                    >
                      {isCurrent ? "Current plan" : "Get started free"}
                    </Link>
                  ) : (
                    <button
                      onClick={() => handleUpgrade(plan.key)}
                      disabled={isCurrent || isLoading}
                      className="w-full py-2.5 rounded-xl text-sm font-bold transition-all hover:-translate-y-0.5 disabled:opacity-60 disabled:cursor-default disabled:hover:translate-y-0"
                      style={
                        isCurrent
                          ? { background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.3)", color: "#10b981" }
                          : plan.highlight
                          ? { background: "linear-gradient(135deg, #60a5fa, #818cf8)", color: "white", boxShadow: "0 4px 16px rgba(96,165,250,0.4)" }
                          : { background: "rgba(96,165,250,0.15)", border: "1px solid rgba(96,165,250,0.35)", color: "#93c5fd" }
                      }
                    >
                      {isLoading ? "Loading…" : isCurrent ? "Current plan" : `Upgrade to ${plan.name}`}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* FAQ */}
        <div
          className="rounded-2xl p-6"
          style={{ background: "rgba(15,30,60,0.6)", border: "1px solid rgba(96,165,250,0.12)" }}
        >
          <h2 className="text-base font-bold mb-5" style={{ color: "var(--text)" }}>Common questions</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[
              { q: "What counts as a problem?", a: "Each question your guru helps you work through. One homework sheet upload can contain multiple problems." },
              { q: "Can I cancel anytime?", a: "Yes. Cancel any time from 'Manage subscription' and you keep access until the end of your billing period." },
              { q: "Does the limit reset monthly?", a: "Yes — your problem count resets on the 1st of every month." },
              { q: "What if I hit my limit?", a: "You'll see a message when you're at the limit. Upgrade to continue or wait until next month." },
            ].map(({ q, a }) => (
              <div key={q}>
                <p className="text-sm font-semibold mb-1" style={{ color: "var(--text)" }}>{q}</p>
                <p className="text-xs leading-relaxed" style={{ color: "rgba(255,255,255,0.5)" }}>{a}</p>
              </div>
            ))}
          </div>
        </div>

      </div>
    </main>
  )
}

export default function PricingPage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-sm" style={{ color: "rgba(255,255,255,0.4)" }}>Loading…</p>
      </main>
    }>
      <PricingInner />
    </Suspense>
  )
}
