// POST /api/orders -> keep a copy of an order request in the logged-in user's account.
// The order itself is still sent to the shop by Netlify Forms; this is only the customer's history.
import { getUser, refreshSession, verifyRequestOrigin } from '@netlify/identity'
import { getStore } from '@netlify/blobs'
import type { Config } from '@netlify/functions'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

const clean = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : ''

const KEEP = 100 // most recent order requests kept per account

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  try { verifyRequestOrigin(req) } catch { return json({ error: 'Bad origin' }, 403) }
  try { await refreshSession() } catch { /* fall through */ }
  const user = await getUser()
  if (!user) return json({ error: 'Not logged in' }, 401)

  let b: Record<string, unknown>
  try { b = await req.json() } catch { return json({ error: 'Bad request' }, 400) }
  const order = clean(b.order, 4000)
  if (!order) return json({ error: 'Empty order' }, 400)

  const record = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    order,
    total: clean(b.total, 30),
    currency: b.currency === 'EUR' ? 'EUR' : 'GBP',
    country: clean(b.country, 60),
  }

  const store = getStore({ name: 'accounts', consistency: 'strong' })
  const key = `orders/${user.id}`
  const list = ((await store.get(key, { type: 'json' })) as unknown[] | null) ?? []
  await store.setJSON(key, [record, ...list].slice(0, KEEP))
  return json({ ok: true, order: record }, 201)
}

export const config: Config = { path: '/api/orders' }
