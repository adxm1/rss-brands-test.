// Red Star Seed Supply: user accounts (Netlify Identity) on /account and the basket.
// Built by esbuild into site/js/account.js (see package.json). Loaded only on account.html and basket.html.
import {
  getUser, login, signup, logout, handleAuthCallback,
  requestPasswordRecovery, updateUser, AuthError,
} from '@netlify/identity'
import type { User } from '@netlify/identity'

type Profile = { name?: string; country?: string; address?: string }
type Order = { id: string; date: string; order: string; total: string; currency: string; country: string }
type AccountData = { email: string; profile: Profile; orders: Order[] }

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
    $('[data-email]', main)!.textContent = user.email
    const list = $<HTMLUListElement>('[data-orders]', main)!
    const none = $('[data-no-orders]', main)!
    try {
      const data = await loadAccount()
      const f = $<HTMLFormElement>('form[data-details]', main)!
      ;(f.elements.namedItem('name') as HTMLInputElement).value = data.profile.name || ''
      ;(f.elements.namedItem('address') as HTMLTextAreaElement).value = data.profile.address || ''
      const sel = f.elements.namedItem('country') as HTMLSelectElement
      if (data.profile.country) sel.value = data.profile.country
      list.textContent = ''
      none.hidden = data.orders.length > 0
      for (const o of data.orders) {
        const li = document.createElement('li')
        const d = document.createElement('span'); d.className = 'od'
        d.textContent = new Date(o.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
        const t = document.createElement('span'); t.textContent = o.total
        const items = document.createElement('span'); items.className = 'oi'
        // the order text is one line per item, then postage and total; show the item lines
        items.textContent = o.order.split('\n').filter(l => !/^(Postage|Total) /.test(l)).join(' · ')
        li.append(d, t, items)
        list.append(li)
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

    $('[data-logout]', main)?.addEventListener('click', async e => {
      e.preventDefault()
      try { await logout() } catch { /* cookies are cleared anyway */ }
      show('out', 'You’re logged out.')
    })
  }
}

/* ---------------- Basket ---------------- */
async function basketPage(form: HTMLFormElement) {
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

  // The site script fires this after the order request has been sent successfully.
  form.addEventListener('rss:sent', (e: Event) => {
    const p = new URLSearchParams((e as CustomEvent<string>).detail)
    api('/api/orders', { method: 'POST', body: JSON.stringify({ order: p.get('order'), total: p.get('subtotal'), currency: p.get('currency'), country: p.get('country') }) })
      .catch(() => { /* the order itself was sent; only the account copy failed */ })
  })
}

const main = $('main[data-account]')
if (main) accountPage(main)
const order = $<HTMLFormElement>('form[name="order"]')
if (order) basketPage(order)
