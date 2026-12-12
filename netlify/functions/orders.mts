// POST /api/orders -> save an order request (guests and account holders) so it appears on /admin,
// and in the customer's account when they are logged in. Netlify Forms still emails the shop as before.
import { getUser, refreshSession, verifyRequestOrigin } from '@netlify/identity'
import type { Config } from '@netlify/functions'
import { clean, createOrder, json } from '../lib/orders.mts'
import { customerMail } from '../lib/email.mts'
import { mailError, sendMail } from '../lib/mailer.mts'

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  try { verifyRequestOrigin(req) } catch { return json({ error: 'Bad origin' }, 403) }

  let b: Record<string, unknown>
  try { b = await req.json() } catch { return json({ error: 'Bad request' }, 400) }
  if (clean(b['bot-field'], 10)) return json({ ok: true }, 201) // honeypot filled: pretend it worked

  const order = clean(b.order, 4000)
  const email = clean(b.email, 200)
  if (!order || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Bad request' }, 400)

  try { await refreshSession() } catch { /* guests have no session */ }
  const user = await getUser()

  const rec = await createOrder({
    date: new Date().toISOString(),
    uid: user?.id ?? null,
    name: clean(b.name, 120),
    email,
    address: clean(b.address, 600),
    country: clean(b.country, 60),
    notes: clean(b.notes, 2000),
    order,
    total: clean(b.total, 30),
    currency: b.currency === 'EUR' ? 'EUR' : 'GBP',
  })
  // "Order request received" email. The basket doesn't wait for this reply, so sending before responding costs the customer nothing
  // and the outcome lands in the function log.
  let emailed = false
  let debug = '' // TEMPORARY while setting up email on the test site: the mail server's reply, so it can be read without the function log
  try {
    await sendMail(rec.email, customerMail('received', rec, new URL(req.url).origin))
    emailed = true
    console.log(`order email ${rec.no} sent`)
  } catch (err) { debug = mailError(err).slice(0, 300); console.error(`order email ${rec.no} not sent: ${debug}`) }
  return json({ ok: true, no: rec.no, emailed, ...(debug ? { debug } : {}) }, 201)
}

// At most 5 order requests a minute from one address, so the form can't be used to send lots of emails
export const config: Config = { path: '/api/orders', rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] } }
