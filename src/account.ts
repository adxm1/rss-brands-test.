// Red Star Seed Supply: user accounts (Netlify Identity) on /account and the basket.
// Built by esbuild into site/js/account.js (see package.json). Loaded on account.html, basket.html and admin.html.
import {
  getUser, login, signup, logout, handleAuthCallback,
  requestPasswordRecovery, updateUser, AuthError,
} from '@netlify/identity'
import type { User } from '@netlify/identity'

type Profile = { name?: string; country?: string; address?: string }
type Status = 'await' | 'paid' | 'desp' | 'canc'
type Order = { no: string; date: string; order: string; total: string; currency: string; status: Status; tracking: string }
type AdminOrder = Order & { uid: string | null; name: string; email: string; address: string; country: string; notes: string; updated: string; deleted?: boolean }
type AccountData = { email: string; profile: Profile; orders: Order[]; admin?: boolean }

const STATUS: Record<Status, string> = { await: 'Awaiting payment', paid: 'Paid', desp: 'Despatched', canc: 'Cancelled' }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })
const lines = (order: string) => order.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e
}
const badge = (s: Status) => el('span', 'st st-' + s, STATUS[s] || s)
// Royal Mail numbers (two letters, nine digits, two letters) link to Royal Mail tracking; anything else is plain text.
function trackingCell(t: string): Node {
  if (!t) return document.createTextNode('–')
  if (!/^[A-Z]{2}\d{9}[A-Z]{2}$/i.test(t)) return document.createTextNode(t)
  const a = el('a', 'tr', t)
  a.href = 'https://www.royalmail.com/track-your-item#/tracking-results/' + encodeURIComponent(t.toUpperCase())
  a.target = '_blank'; a.rel = 'noopener'
  return a
}

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T | null

// Header account icon: solid red while logged in (the site script sets it on page load; this keeps it right after log in/out).
function markIcon(on: boolean) {
  document.querySelectorAll('header .acct').forEach(a => { a.classList.toggle('in', on); a.setAttribute('aria-label', on ? 'Account (logged in)' : 'Account') })
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { credentials: 'same-origin', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } })
  if (!r.ok) throw new Error(String(r.status))
  return r.json() as Promise<T>
}
const loadAccount = () => api<AccountData>('/api/account')

// Turn library errors into plain words.
function say(err: unknown, fallback: string): string {
  const m = err instanceof Error ? err.message.toLowerCase() : ''
  if (m.includes('not confirmed')) return 'Please confirm your email first: open the link we emailed you.'
  if (m.includes('already') && m.includes('registered')) return 'That email already has an account. Log in, or reset your password.'
  if (m.includes('invalid') || m.includes('credentials') || (err instanceof AuthError && (err.status === 400 || err.status === 401)))
    return 'Email or password not recognised.'
  if (m.includes('password') && m.includes('6')) return 'Use a longer password.'
  return fallback
}

function busy(form: HTMLFormElement, on: boolean) {
  const b = form.querySelector('button[type="submit"]') as HTMLButtonElement | null
  if (b) b.disabled = on
}

/* ---------------- Account page ---------------- */
async function accountPage(main: HTMLElement) {
  const msg = $('[data-acc-msg]', main)!
  const views = Array.from(main.querySelectorAll<HTMLElement>('[data-view]'))
  const h1 = $('h1', main)
  const show = (name: string, text = '') => {
    views.forEach(v => { v.hidden = v.dataset.view !== name })
    msg.textContent = text
    if (h1) h1.textContent = name === 'in' ? 'Your account' : 'Account'
    if (name === 'in' || name === 'out') markIcon(name === 'in')
  }
  const status = (form: HTMLFormElement, text: string) => { const s = $('.status', form); if (s) s.textContent = text }

  // text (e.g. "Password saved.") goes at the start of the logged-in strip
  const fillIn = async (user: User, text = '') => {
    show('in')
    $('[data-acc-pre]', main)!.textContent = text ? text + ' ' : ''
    $('[data-email]', main)!.textContent = user.email ?? ''
    const table = $<HTMLTableElement>('[data-orders]', main)!
    const tbody = table.tBodies[0]
    const none = $('[data-no-orders]', main)!
    try {
      const data = await loadAccount()
      const f = $<HTMLFormElement>('form[data-details]', main)!
      ;(f.elements.namedItem('name') as HTMLInputElement).value = data.profile.name || ''
      ;(f.elements.namedItem('address') as HTMLTextAreaElement).value = data.profile.address || ''
      const sel = f.elements.namedItem('country') as HTMLSelectElement
      if (data.profile.country) sel.value = data.profile.country
      $('[data-admin]', main)!.hidden = !data.admin
      tbody.textContent = ''
      none.hidden = data.orders.length > 0
      table.hidden = data.orders.length === 0
      for (const o of data.orders) {
        const tr = el('tr')
        const tdTrack = el('td'); tdTrack.dataset.l = 'Tracking:'; tdTrack.append(trackingCell(o.tracking))
        const tdStatus = el('td'); tdStatus.append(badge(o.status))
        const btn = el('button', 'vw', 'View'); btn.type = 'button'
        const tdView = el('td'); tdView.append(btn)
        tr.append(el('td', 'on', o.no), el('td', '', day(o.date)), tdTrack, tdStatus, tdView)
        const det = el('tr', 'det'); det.hidden = true
        const dtd = el('td', '', lines(o.order).join(' · ')); dtd.colSpan = 5; det.append(dtd)
        btn.setAttribute('aria-expanded', 'false')
        btn.addEventListener('click', () => {
          const open = Boolean(det.hidden)
          det.hidden = !open; tr.classList.toggle('open', open)
          btn.textContent = open ? 'Hide' : 'View'; btn.setAttribute('aria-expanded', String(open))
        })
        tbody.append(tr, det)
      }
    } catch {
      msg.textContent = 'Your details didn’t load. Refresh the page to try again.'
    }
  }

  // Links from emails (confirm address, reset password)
  try {
    const result = await handleAuthCallback()
    if (result?.type === 'recovery') { show('reset'); history.replaceState(null, '', '/account'); }
    else if (result?.type === 'confirmation' && result.user) { history.replaceState(null, '', '/account'); await fillIn(result.user, 'Email confirmed.') }
    else if (result) history.replaceState(null, '', '/account')
    if (result?.type === 'recovery' || result?.type === 'confirmation') { wire(); return }
  } catch {
    history.replaceState(null, '', '/account')
    msg.textContent = 'That link has expired or has already been used.'
  }

  const user = await getUser()
  if (user) await fillIn(user, msg.textContent || '')
  else show('out', msg.textContent || '')
  wire()

  function wire() {
    const loginForm = $<HTMLFormElement>('form[data-login]', main)!
    loginForm.addEventListener('submit', async e => {
      e.preventDefault(); busy(loginForm, true); status(loginForm, '')
      const fd = new FormData(loginForm)
      try { const u = await login(String(fd.get('email')), String(fd.get('password'))); loginForm.reset(); await fillIn(u) }
      catch (err) { status(loginForm, say(err, 'That didn’t work. Check your connection and try again.')) }
      finally { busy(loginForm, false) }
    })

    const signupForm = $<HTMLFormElement>('form[data-signup]', main)!
    signupForm.addEventListener('submit', async e => {
      e.preventDefault(); busy(signupForm, true); status(signupForm, '')
      const fd = new FormData(signupForm)
      try {
        const u = await signup(String(fd.get('email')), String(fd.get('password')))
        signupForm.reset()
        if (u && u.confirmedAt) await fillIn(u, 'Account created.')
        else show('out', 'Check your email: we’ve sent a link to confirm your address.')
      } catch (err) { status(signupForm, say(err, 'That didn’t work. Check your connection and try again.')) }
      finally { busy(signupForm, false) }
    })

    $('[data-show-forgot]', main)?.addEventListener('click', e => { e.preventDefault(); show('forgot') })
    $('[data-show-login]', main)?.addEventListener('click', e => { e.preventDefault(); show('out') })

    const forgotForm = $<HTMLFormElement>('form[data-forgot]', main)!
    forgotForm.addEventListener('submit', async e => {
      e.preventDefault(); busy(forgotForm, true)
      const email = String(new FormData(forgotForm).get('email'))
      try { await requestPasswordRecovery(email) } catch { /* same reply either way */ }
      forgotForm.reset(); busy(forgotForm, false)
      show('out', 'If that email has an account, we’ve sent a link to reset the password.')
    })

    const resetForm = $<HTMLFormElement>('form[data-reset]', main)!
    resetForm.addEventListener('submit', async e => {
      e.preventDefault(); busy(resetForm, true); status(resetForm, '')
      try {
        const u = await updateUser({ password: String(new FormData(resetForm).get('password')) })
        resetForm.reset(); await fillIn(u, 'Password saved.')
      } catch (err) { status(resetForm, say(err, 'That didn’t save. Open the reset link from your email again.')) }
      finally { busy(resetForm, false) }
    })

    const detailsForm = $<HTMLFormElement>('form[data-details]', main)!
    detailsForm.addEventListener('submit', async e => {
      e.preventDefault(); busy(detailsForm, true); status(detailsForm, '')
      const fd = new FormData(detailsForm)
      try {
        await api('/api/account', { method: 'PUT', body: JSON.stringify({ name: fd.get('name'), country: fd.get('country'), address: fd.get('address') }) })
        status(detailsForm, 'Saved.')
      } catch { status(detailsForm, 'That didn’t save. Log in again and retry.') }
      finally { busy(detailsForm, false) }
    })

    // Delete account: link opens a box that asks for the password again
    const delOpen = $<HTMLButtonElement>('[data-del-open]', main)!
    const delForm = $<HTMLFormElement>('form[data-delete]', main)!
    const delClose = () => { delForm.reset(); status(delForm, ''); delForm.hidden = true; delOpen.hidden = false }
    delOpen.addEventListener('click', () => { delOpen.hidden = true; delForm.hidden = false; (delForm.elements.namedItem('password') as HTMLInputElement).focus() })
    $('[data-del-cancel]', main)!.addEventListener('click', () => { delClose(); delOpen.focus() })
    delForm.addEventListener('submit', async e => {
      e.preventDefault(); busy(delForm, true); status(delForm, '')
      try {
        const r = await fetch('/api/account', { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: String(new FormData(delForm).get('password')) }) })
        if (r.status === 403) { status(delForm, 'Password not recognised.'); return }
        if (!r.ok) throw new Error(String(r.status))
        try { await logout() } catch { /* the login no longer exists */ }
        try { localStorage.removeItem('gotrue.user') } catch { /* private mode */ }
        document.cookie = 'nf_jwt=; Max-Age=0; path=/; secure; samesite=lax'
        document.cookie = 'nf_refresh=; Max-Age=0; path=/; secure; samesite=lax'
        delClose()
        show('out', 'Your account has been deleted.')
      } catch { status(delForm, 'That didn’t work. Check your connection and try again.') }
      finally { busy(delForm, false) }
    })

    $('[data-logout]', main)?.addEventListener('click', async e => {
      e.preventDefault()
      try { await logout() } catch { /* cookies are cleared anyway */ }
      show('out', 'You’re logged out.')
    })
  }
}

/* ---------------- Basket ---------------- */
async function basketPage(form: HTMLFormElement) {
  // The site script fires this after the order request has been sent by Netlify Forms.
  // Save it for /admin (and the customer's account if logged in). keepalive: the page may move on.
  form.addEventListener('rss:sent', (e: Event) => {
    const p = new URLSearchParams((e as CustomEvent<string>).detail)
    const f = (k: string) => p.get(k) || ''
    fetch('/api/orders', {
      method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order: f('order'), total: f('subtotal'), currency: f('currency'), country: f('country'),
        name: f('name'), email: f('email'), address: f('address'), notes: f('notes'), 'bot-field': f('bot-field') }),
    }).catch(() => { /* the order itself was sent by Netlify Forms */ })
  })

  const user = await getUser()
  markIcon(!!user)
  if (!user) return
  const note = $('[data-acc-note]')
  const set = (name: string, value: string | undefined) => {
    const el = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null
    if (el && value && !el.value) el.value = value
  }
  set('email', user.email)
  try {
    const data = await loadAccount()
    set('name', data.profile.name)
    set('address', data.profile.address)
    const sel = form.elements.namedItem('country') as HTMLSelectElement | null
    if (sel && data.profile.country && Array.from(sel.options).some(o => o.value === data.profile.country) && sel.value !== data.profile.country) {
      sel.value = data.profile.country
      sel.dispatchEvent(new Event('change')) // re-price the basket for that country
    }
  } catch { /* basket still works without saved details */ }
  if (note) { note.textContent = `Logged in as ${user.email}. Your saved details are filled in, and this request will appear in your account.`; note.hidden = false }
}

/* ---------------- Admin: every order, change status and tracking ---------------- */
async function adminPage(main: HTMLElement) {
  const msg = $('[data-acc-msg]', main)!
  const loading = $('[data-loading]', main)!
  const wrap = $('[data-adm]', main)!
  const stop = (text: string, link = false) => {
    loading.hidden = true; msg.textContent = text
    if (link) { msg.append(' '); const a = el('a', '', 'Log in'); a.href = '/account'; msg.append(a) }
  }
  const user = await getUser()
  markIcon(!!user)
  if (!user) return stop('Log in with the shop account to see orders.', true)

  let orders: AdminOrder[]
  try {
    const r = await fetch('/api/admin/orders', { credentials: 'same-origin' })
    if (r.status === 403) return stop('This page is only for the shop owner.')
    if (r.status === 401) return stop('Log in with the shop account to see orders.', true)
    if (!r.ok) throw new Error(String(r.status))
    orders = ((await r.json()) as { orders: AdminOrder[] }).orders
  } catch { return stop('Orders didn’t load. Refresh the page to try again.') }

  loading.hidden = true; wrap.hidden = false
  const filters = $('[data-filters]', main)!
  const list = $('[data-list]', main)!
  const none = $('[data-none]', main)!
  let current: Status | 'all' = 'all'
  const tabs: [Status | 'all', string][] = [['await', STATUS.await], ['paid', STATUS.paid], ['desp', STATUS.desp], ['canc', STATUS.canc], ['all', 'All']]

  const drawFilters = () => {
    filters.textContent = ''
    for (const [k, label] of tabs) {
      const n = k === 'all' ? orders.length : orders.filter(o => o.status === k).length
      const b = el('button', '', `${label} (${n})`); b.type = 'button'
      b.setAttribute('aria-pressed', String(k === current))
      b.addEventListener('click', () => { current = k; drawFilters(); drawList() })
      filters.append(b)
    }
  }

  const card = (o: AdminOrder) => {
    const box = el('div', 'adm-o')
    const head = el('div', 'adm-h')
    head.append(el('b', '', o.no), el('span', 'dim', day(o.date)), badge(o.status))
    if (o.deleted) head.append(el('span', 'dim', 'Account deleted'))
    else if (!o.uid) head.append(el('span', 'dim', 'No account'))
    head.append(el('span', 'tot', o.total))
    const info = el('div', 'adm-c')
    const row = (label: string, value: string, wide = false) => {
      const d = el('div', wide ? 'w' : ''); d.append(label + ': ', el('span', '', value)); info.append(d)
    }
    row('Customer', [o.name, o.email].filter(Boolean).join(', '))
    row('Deliver to', [o.address.replace(/\s*\n\s*/g, ', '), o.country].filter(Boolean).join(', '))
    row('Items', lines(o.order).filter(l => !/^Total /.test(l)).join(' · '), true)
    if (o.notes) row('Notes', o.notes, true)

    // "Email the customer" tick box: shown when the status is changed to paid / despatched / cancelled
    const MAIL_LABEL: Partial<Record<Status, string>> = { paid: '“payment received”', desp: '“on its way”', canc: '“cancelled”' }
    const MAIL_DONE: Partial<Record<Status, string>> = { paid: '“Payment received”', desp: '“On its way”', canc: '“Cancelled”' }
    const mail = el('label', 'check'); mail.hidden = true
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = true
    const mailText = el('span'); mail.append(cb, mailText)

    const form = el('form', 'adm-row')
    const sel = el('select'); sel.setAttribute('aria-label', 'Status')
    for (const k of Object.keys(STATUS) as Status[]) { const op = el('option', '', STATUS[k]); op.value = k; op.selected = k === o.status; sel.append(op) }
    const inp = el('input'); inp.placeholder = 'Tracking no.'; inp.value = o.tracking; inp.maxLength = 60; inp.setAttribute('aria-label', 'Tracking number')
    inp.autocomplete = 'off'
    const save = el('button', 'go', 'Save'); save.type = 'submit'
    const del = el('button', 'del', 'Delete'); del.type = 'button'
    form.append(sel, inp, save, del)
    const ok = el('p', 'adm-ok'); ok.setAttribute('role', 'status')
    const syncMail = () => {
      const s = sel.value as Status
      const label = s !== o.status ? MAIL_LABEL[s] : undefined
      mail.hidden = !label
      if (label) mailText.textContent = `Email the customer the ${label} email`
    }
    sel.addEventListener('change', () => { cb.checked = true; syncMail() })

    // Delete: asks first in a box under the row
    del.addEventListener('click', () => {
      if (box.querySelector('.adm-cf')) return
      const cf = el('div', 'adm-cf')
      const yes = el('button', 'go', 'Yes, delete'); yes.type = 'button'
      const no = el('button', 'no', 'Keep it'); no.type = 'button'
      cf.append(el('span', '', `Delete ${o.no} for good? It also goes from the customer’s order history.`), yes, no)
      form.after(cf); no.focus()
      no.addEventListener('click', () => { cf.remove(); del.focus() })
      yes.addEventListener('click', async () => {
        yes.disabled = true; no.disabled = true
        try {
          await api('/api/admin/orders', { method: 'DELETE', body: JSON.stringify({ no: o.no }) })
          orders.splice(orders.indexOf(o), 1)
          box.remove()
          msg.textContent = `Deleted ${o.no}.`
          drawFilters()
          none.hidden = list.children.length > 0
        } catch {
          cf.remove(); ok.textContent = 'That didn’t delete. Refresh the page and try again.'
        }
      })
    })
    form.addEventListener('submit', async e => {
      e.preventDefault(); save.disabled = true; ok.textContent = ''
      try {
        const notify = !mail.hidden && cb.checked
        const r = await api<{ order: AdminOrder; emailed?: boolean; emailError?: string }>('/api/admin/orders', { method: 'PUT', body: JSON.stringify({ no: o.no, status: sel.value, tracking: inp.value, notify }) })
        Object.assign(o, r.order)
        const t = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })
        head.querySelector('.st')!.replaceWith(badge(o.status))
        drawFilters()
        const sent = r.emailed ? ` ${MAIL_DONE[o.status]} email sent to ${o.email}.` : r.emailError ? ' The email didn’t send. Check the email settings, or email the customer yourself.' : ''
        ok.textContent = `Saved ${t}.${sent}`
        syncMail()
      } catch { ok.textContent = 'That didn’t save. Refresh the page and try again.' }
      finally { save.disabled = false }
    })
    box.append(head, info, form, mail, ok)
    return box
  }

  const drawList = () => {
    list.textContent = ''
    const shown = current === 'all' ? orders : orders.filter(o => o.status === current)
    none.hidden = shown.length > 0
    for (const o of shown) list.append(card(o))
  }
  drawFilters(); drawList()
}

const main = $('main[data-account]')
if (main) accountPage(main)
const order = $<HTMLFormElement>('form[name="order"]')
if (order) basketPage(order)
const adm = $('main[data-admin]')
if (adm) adminPage(adm)
