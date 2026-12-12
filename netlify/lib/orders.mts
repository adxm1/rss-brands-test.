// Shared by the account, orders and admin functions.
// Store "accounts" (strong consistency):
//   profile/<uid>       saved details
//   order/<no>          one order (guest or account holder)
//   user/<uid>/<no>     marker: lists an account holder's orders by prefix, no read-modify-write
import { getStore } from '@netlify/blobs'

export const store = () => getStore({ name: 'accounts', consistency: 'strong' })

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

// Keep line breaks and tabs, drop other control characters, trim, cap the length.
export const clean = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : ''

export const STATUSES = ['await', 'paid', 'desp', 'canc'] as const
export type Status = typeof STATUSES[number]

export type Order = {
  no: string; date: string; uid: string | null
  name: string; email: string; address: string; country: string; notes: string
  order: string; total: string; currency: 'GBP' | 'EUR'
  status: Status; tracking: string; updated: string
  deleted?: boolean // the customer deleted their account; the order is kept for the shop's records
}

export const NO_RE = /^RS-\d{6}-\d{4}$/

// Order number: RS-<yymmdd>-<4 random digits>. Created with onlyIfNew, so a clash just picks another number.
function makeNo(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  const day = `${p(d.getUTCFullYear() % 100)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`
  const r = crypto.getRandomValues(new Uint16Array(1))[0] % 10000
  return `RS-${day}-${String(r).padStart(4, '0')}`
}

export async function createOrder(fields: Omit<Order, 'no' | 'status' | 'tracking' | 'updated'>): Promise<Order> {
  const s = store()
  for (let i = 0; i < 8; i++) {
    const rec: Order = { ...fields, no: makeNo(new Date(fields.date)), status: 'await', tracking: '', updated: fields.date }
    const { modified } = await s.setJSON(`order/${rec.no}`, rec, { onlyIfNew: true })
    if (modified) {
      if (rec.uid) await s.set(`user/${rec.uid}/${rec.no}`, '1')
      return rec
    }
  }
  throw new Error('Could not create an order number')
}

export async function getOrders(keys: string[]): Promise<Order[]> {
  const s = store()
  const out: Order[] = []
  for (let i = 0; i < keys.length; i += 25) {
    const batch = await Promise.all(keys.slice(i, i + 25).map(k => s.get(k, { type: 'json' }) as Promise<Order | null>))
    for (const o of batch) if (o) out.push(o)
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

export const isAdmin = (email: string | undefined) => {
  const list = (process.env.RSS_ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean)
  return !!email && list.includes(email.toLowerCase())
}
