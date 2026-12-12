// GET /api/account  -> the logged-in user's saved details and orders (with status and tracking)
// PUT /api/account  -> save details (name, delivery country, delivery address)
import { getUser, refreshSession, verifyRequestOrigin } from '@netlify/identity'
import type { Config } from '@netlify/functions'
import { clean, createOrder, getOrders, isAdmin, json, store } from '../lib/orders.mts'

type Legacy = { date: string; order: string; total: string; currency: string; country: string }

export default async (req: Request) => {
  try { await refreshSession() } catch { /* fall through: getUser decides */ }
  const user = await getUser()
  if (!user) return json({ error: 'Not logged in' }, 401)
  const s = store()

  if (req.method === 'GET') {
    const profile = ((await s.get(`profile/${user.id}`, { type: 'json' })) ?? {}) as { name?: string; address?: string }

    // One-off: move order requests saved by the first version (orders/<uid>) into numbered orders.
    const legacy = (await s.get(`orders/${user.id}`, { type: 'json' })) as Legacy[] | null
    if (legacy) {
      await s.delete(`orders/${user.id}`)
      for (const o of legacy.slice().reverse()) {
        await createOrder({
          date: o.date, uid: user.id, name: profile.name || '', email: user.email || '', address: profile.address || '',
          country: o.country || '', notes: '', order: o.order, total: o.total, currency: o.currency === 'EUR' ? 'EUR' : 'GBP',
        })
      }
    }

    const { blobs } = await s.list({ prefix: `user/${user.id}/` })
    const orders = (await getOrders(blobs.map(b => 'order/' + b.key.split('/').pop()))).map(o => ({
      no: o.no, date: o.date, order: o.order, total: o.total, currency: o.currency, status: o.status, tracking: o.tracking,
    }))
    return json({ email: user.email, profile, orders, admin: isAdmin(user.email) })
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
    await s.setJSON(`profile/${user.id}`, profile)
    return json({ profile })
  }

  return json({ error: 'Method not allowed' }, 405)
}

export const config: Config = { path: '/api/account' }
