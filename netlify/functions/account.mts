// GET /api/account  -> the logged-in user's saved details and order requests
// PUT /api/account  -> save details (name, delivery country, delivery address)
import { getUser, refreshSession, verifyRequestOrigin } from '@netlify/identity'
import { getStore } from '@netlify/blobs'
import type { Config } from '@netlify/functions'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

// Keep line breaks and tabs, drop other control characters, trim, cap the length.
const clean = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : ''

export default async (req: Request) => {
  try { await refreshSession() } catch { /* fall through: getUser decides */ }
  const user = await getUser()
  if (!user) return json({ error: 'Not logged in' }, 401)

  const store = getStore({ name: 'accounts', consistency: 'strong' })

  if (req.method === 'GET') {
    const [profile, orders] = await Promise.all([
      store.get(`profile/${user.id}`, { type: 'json' }),
      store.get(`orders/${user.id}`, { type: 'json' }),
    ])
    return json({ email: user.email, profile: profile ?? {}, orders: orders ?? [] })
  }

  if (req.method === 'PUT') {
    try { verifyRequestOrigin(req) } catch { return json({ error: 'Bad origin' }, 403) }
    let b: Record<string, unknown>
    try { b = await req.json() } catch { return json({ error: 'Bad request' }, 400) }
    const profile = {
      name: clean(b.name, 120),
      country: clean(b.country, 60),
      address: clean(b.address, 600),
    }
    await store.setJSON(`profile/${user.id}`, profile)
    return json({ profile })
  }

  return json({ error: 'Method not allowed' }, 405)
}

export const config: Config = { path: '/api/account' }
