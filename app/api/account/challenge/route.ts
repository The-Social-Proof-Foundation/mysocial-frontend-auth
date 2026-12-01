import { NextRequest, NextResponse } from 'next/server'

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'https://salt.testnet.mysocial.network'

/** Single-use nonce for an account signature (phrase registration or lookup). */
export async function POST(request: NextRequest) {
  const headers = new Headers({ 'content-type': 'application/json' })
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) headers.set('x-forwarded-for', forwarded)
  const response = await fetch(`${API_BASE.replace(/\/$/, '')}/account/challenge`, {
    method: 'POST',
    headers,
    cache: 'no-store',
  })
  return new NextResponse(await response.text(), {
    status: response.status,
    headers: { 'content-type': response.headers.get('content-type') ?? 'text/plain' },
  })
}
