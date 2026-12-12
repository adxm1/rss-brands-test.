// GET /api/admin/orders -> every order, newest first (shop owner only)
// PUT /api/admin/orders -> { no, status, tracking, notify }: update one order; notify emails the customer (paid / despatched / cancelled)
// DELETE /api/admin/orders -> { no }: delete one order for good (also leaves the customer's order history)
// Shop owner = a logged-in user whose email is in the RSS_ADMIN_EMAILS environment variable (comma-separated).
import { getUser, refreshSession, verifyRequestOrigin } from '@netlify/identity'
import type { Config } from '@netlify/functions'
import { NO_RE, STATUSES, clean, getOrders, isAdmin, json, store, type Order, type Status } from '../lib/orders.mts'
import { customerMail } from '../lib/email.mts'
import { mailError, sendMail } from '../lib/mailer.mts'

export default async (req: Request) => {
  try { await refreshSession() } catch { /* fall through */ }
  const user = await getUser()
  if (!user) return json({ error: 'Not logged in' }, 401)
  if (!isAdmin(user.email)) return json({ error: 'Forbidden' }, 403)
  const s = store()

  if (req.method === 'GET') {
    const { blobs } = await s.list({ prefix: 'order/' })
    return json({ orders: await getOrders(blobs.map(b => b.key)) })
  }

  if (req.method === 'PUT') {
    try { verifyRequestOrigin(req) } catch { return json({ error: 'Bad origin' }, 403) }
    let b: Record<string, unknown>
    try { b = await req.json() } catch { return json({ error: 'Bad request' }, 400) }
    const no = typeof b.no === 'string' && NO_RE.test(b.no) ? b.no : ''
    const status = STATUSES.includes(b.status as Status) ? (b.status as Status) : null
    if (!no || !status) return json({ error: 'Bad request' }, 400)
    const rec = (await s.get(`order/${no}`, { type: 'json' })) as Order | null
    if (!rec) return json({ error: 'Not found' }, 404)
    const next: Order = { ...rec, status, tracking: clean(b.tracking, 60), updated: new Date().toISOString() }
    await s.setJSON(`order/${no}`, next)
    let emailed = false, emailError = ''
    if (b.notify === true && (status === 'paid' || status === 'desp' || status === 'canc')) {
      try { await sendMail(next.email, customerMail(status, next, new URL(req.url).origin)); emailed = true; console.log(`status email ${no} (${status}) sent`) }
      catch (err) { emailError = 'not sent'; console.error(`status email ${no} not sent: ${mailError(err)}`) }
    }
    return json({ order: next, emailed, emailError })
  }

  if (req.method === 'DELETE') {
    try { verifyRequestOrigin(req) } catch { return json({ error: 'Bad origin' }, 403) }
    let b: Record<string, unknown>
    try { b = await req.json() } catch { return json({ error: 'Bad request' }, 400) }
    const no = typeof b.no === 'string' && NO_RE.test(b.no) ? b.no : ''
    if (!no) return json({ error: 'Bad request' }, 400)
    const rec = (await s.get(`order/${no}`, { type: 'json' })) as Order | null
    if (rec?.uid) await s.delete(`user/${rec.uid}/${no}`)
    await s.delete(`order/${no}`)
    return json({ ok: true })
  }

  return json({ error: 'Method not allowed' }, 405)
}

export const config: Config = { path: '/api/admin/orders' }
