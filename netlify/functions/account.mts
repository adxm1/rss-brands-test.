// GET /api/account  -> the logged-in user's saved details and orders (with status and tracking)
// PUT /api/account  -> save details (name, delivery country, delivery address)
// DELETE /api/account -> { password }: delete the account (login, saved details, link to orders).
//   Orders stay on /admin, marked as from a deleted account, for the shop's records.
import { AuthError, admin, getUser, login, refreshSession, verifyRequestOrigin } from '@netlify/identity'
import type { Config } from '@netlify/functions'
import { clean, createOrder, getOrders, isAdmin, json, store, type Order } from '../lib/orders.mts'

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

  if (req.method === 'DELETE') {
    try { verifyRequestOrigin(req) } catch { return json({ error: 'Bad origin' }, 403) }
    let b: Record<string, unknown>
    try { b = await req.json() } catch { return json({ error: 'Bad request' }, 400) }
    const password = typeof b.password === 'string' ? b.password : ''
    if (!password || !user.email) return json({ error: 'Wrong password' }, 403)
    // Check the password again, so a phone or laptop left logged in can't delete the account.
    try {
      const again = await login(user.email, password)
      if (again.id !== user.id) return json({ error: 'Wrong password' }, 403)
    } catch (err) {
      if (err instanceof AuthError && (err.status === 400 || err.status === 401)) return json({ error: 'Wrong password' }, 403)
      return json({ error: 'Could not check the password' }, 502)
    }
    const { blobs } = await s.list({ prefix: `user/${user.id}/` })
    for (const m of blobs) {
      const no = m.key.split('/').pop()
      const o = (await s.get(`order/${no}`, { type: 'json' })) as Order | null
      if (o) await s.setJSON(`order/${no}`, { ...o, uid: null, deleted: true })
      await s.delete(m.key)
    }
    await s.delete(`profile/${user.id}`)
    await s.delete(`orders/${user.id}`) // first-version order list, if it was never moved
    try { await admin.deleteUser(user.id) } catch { return json({ error: 'Login not deleted' }, 500) }
    return json({ ok: true })
  }

  return json({ error: 'Method not allowed' }, 405)
}

export const config: Config = { path: '/api/account' }
