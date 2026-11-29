import { NextRequest, NextResponse } from "next/server"
import { genAI } from "@/lib/gemini"
import { PARSE_HOMEWORK_PROMPT } from "@/lib/prompts"
import { stripDataUrlPrefix } from "@/lib/image-utils"
import { adminAuth } from "@/lib/firebase-admin"
import { checkUsage, incrementUsage } from "@/lib/usage"
import type { ParseHomeworkRequest } from "@/types"

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]
const MAX_IMAGES = 10
const MAX_IMAGE_BYTES = 4 * 1024 * 1024

function clampBbox(bbox: { x: number; y: number; w: number; h: number }) {
  const x = Math.max(0, Math.min(97, bbox.x))
  const y = Math.max(0, Math.min(97, bbox.y))
  const w = Math.max(2, Math.min(100 - x, bbox.w))
  const h = Math.max(2, Math.min(100 - y, bbox.h))
  return { x, y, w, h }
}

function normaliseBbox(
  problems: Array<{ bbox?: { x: number; y: number; w: number; h: number }; page?: number }>
) {
  const needsNorm = problems.some(
    (p) => p.bbox && (p.bbox.x > 100 || p.bbox.y > 100 || p.bbox.w > 100 || p.bbox.h > 100)
  )

  if (needsNorm) {
    // Gemini returned an internal coordinate system — scale to 0-100 using max extent per page.
    const pageExtent = new Map<number, { maxX: number; maxY: number }>()
    for (const p of problems) {
      if (!p.bbox) continue
      const page = p.page ?? 0
      const cur = pageExtent.get(page) ?? { maxX: 0, maxY: 0 }
      pageExtent.set(page, {
        maxX: Math.max(cur.maxX, p.bbox.x + p.bbox.w),
        maxY: Math.max(cur.maxY, p.bbox.y + p.bbox.h),
      })
    }

    problems = problems.map((p) => {
      if (!p.bbox) return p
      const page = p.page ?? 0
      const { maxX, maxY } = pageExtent.get(page) ?? { maxX: 1, maxY: 1 }
      const pct = (v: number, max: number) => Math.round((v / max) * 100 * 10) / 10
      return {
        ...p,
        bbox: { x: pct(p.bbox.x, maxX), y: pct(p.bbox.y, maxY), w: pct(p.bbox.w, maxX), h: pct(p.bbox.h, maxY) },
      }
    })
  }

  // Always clamp to valid range so CroppedImage never receives out-of-bounds coords.
  return problems.map((p) => p.bbox ? { ...p, bbox: clampBbox(p.bbox) } : p)
}

export async function POST(req: NextRequest) {
  // Verify auth and check usage limit — anonymous/guest users are skipped (demo mode)
  const token = req.headers.get("Authorization")?.replace("Bearer ", "")
  let authedUid: string | null = null
  let isAnonymous = false

  if (token) {
    try {
      const decoded = await adminAuth.verifyIdToken(token)
      authedUid = decoded.uid
      isAnonymous = decoded.firebase?.sign_in_provider === "anonymous"
    } catch (err) {
      const msg = err instanceof Error ? err.message : ""
      // If Firebase Admin isn't configured (missing env var), skip auth rather than blocking users
      if (msg.includes("FIREBASE_SERVICE_ACCOUNT_KEY") || msg.includes("credential")) {
        console.error("Firebase Admin not configured — skipping auth:", msg)
      } else {
        return NextResponse.json({ error: "Invalid auth token" }, { status: 401 })
      }
    }
  }

  // Gate usage for real (non-anonymous) users
  if (authedUid && !isAnonymous) {
    const usage = await checkUsage(authedUid)
    if (!usage.allowed) {
      return NextResponse.json(
        {
          error: `You've used all ${usage.limit} problems on your ${usage.plan} plan this month. Upgrade to continue.`,
          code: "USAGE_LIMIT",
          plan: usage.plan,
          used: usage.used,
          limit: usage.limit,
        },
        { status: 402 }
      )
    }
  }

  let body: ParseHomeworkRequest
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
  }

  const { images } = body

  if (!images || !Array.isArray(images) || images.length === 0) {
    return NextResponse.json({ error: "At least one image is required" }, { status: 400 })
  }

  if (images.length > MAX_IMAGES) {
    return NextResponse.json({ error: `Too many images (max ${MAX_IMAGES})` }, { status: 400 })
  }

  for (const img of images) {
    if (!ALLOWED_MIME_TYPES.includes(img.mimeType)) {
      return NextResponse.json({ error: "Unsupported image type" }, { status: 400 })
    }
    // base64 encodes 3 bytes as 4 chars, so this approximates decoded size
    const approxBytes = (img.imageBase64?.length ?? 0) * 0.75
    if (approxBytes > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: "Image too large (max 4MB)" }, { status: 413 })
    }
  }

  const imageParts = images.map((img) => ({
    inlineData: {
      mimeType: img.mimeType,
      data: stripDataUrlPrefix(img.imageBase64),
    },
  }))

  try {
    const model = genAI.getGenerativeModel({ model: "gemini-flash-lite-latest" })
    const result = await model.generateContent([
      ...imageParts,
      { text: PARSE_HOMEWORK_PROMPT },
    ])

    const text = result.response.text()
    const usage = result.response.usageMetadata

    let problems
    try {
      problems = JSON.parse(text)
    } catch {
      const match = text.match(/\[[\s\S]*\]/)
      if (match) {
        try {
          problems = JSON.parse(match[0])
        } catch {
          return NextResponse.json(
            { error: "Could not read your homework. Try a clearer photo." },
            { status: 422 }
          )
        }
      } else {
        return NextResponse.json(
          { error: "Could not read your homework. Try a clearer photo." },
          { status: 422 }
        )
      }
    }

    if (!Array.isArray(problems) || problems.length === 0) {
      return NextResponse.json(
        { error: "No problems found. Make sure the image shows homework questions." },
        { status: 422 }
      )
    }

    const normalisedProblems = normaliseBbox(problems)

    // Increment usage counter for real users
    if (authedUid && !isAnonymous) {
      await incrementUsage(authedUid, normalisedProblems.length)
    }

    return NextResponse.json({
      problems: normalisedProblems,
      usage: {
        input_tokens: usage?.promptTokenCount ?? 0,
        output_tokens: usage?.candidatesTokenCount ?? 0,
      },
    })
  } catch (err) {
    console.error("parse-homework error:", err)
    return NextResponse.json({ error: "Failed to analyze image. Please try again." }, { status: 500 })
  }
}
