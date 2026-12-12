// Customer emails: order received, payment received, despatched, cancelled. Plain HTML tables with inline styles so mail apps show them properly.
import type { Order } from './orders.mts'

export type Mail = { subject: string; html: string; text: string }
export type Kind = 'received' | 'paid' | 'desp' | 'canc'

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const FONT = "'Courier New',Courier,monospace"
const C = { bg: '#141110', card: '#1c1816', text: '#e2ddd3', dim: '#b0aca7', red: '#C8102E', redText: '#EE4560', line: '#3a3330' }

// "1 x Pocket Tee Ivy (XL) @ £40 = £40" -> ["1 × Pocket Tee Ivy (XL)", "£40"]; "Postage free" / "Total £40 (GBP)" -> label + value
function rows(order: string): [string, string, boolean][] {
  return order.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    let m = l.match(/^(\d+) x (.+) @ .+ = (.+)$/)
    if (m) return [`${m[1]} × ${m[2]}`, m[3], false]
    m = l.match(/^Total (\S+)/)
    if (m) return ['Total', m[1], true]
    m = l.match(/^Postage (.+)$/)
    if (m) return ['Postage', m[1], false]
    return [l, '', false]
  })
}

const trackUrl = (t: string) => /^[A-Z]{2}\d{9}[A-Z]{2}$/i.test(t)
  ? 'https://www.royalmail.com/track-your-item#/tracking-results/' + encodeURIComponent(t.toUpperCase()) : ''

export function customerMail(kind: Kind, o: Order, site: string): Mail {
  const first = (o.name || '').trim().split(/\s+/)[0]
  const hi = first ? `Hi ${first},` : 'Hello,'
  const acct = !!o.uid
  const t = o.tracking
  const tu = trackUrl(t)

  const copy = {
    received: {
      subject: `Order ${o.no} received`,
      title: 'Order received',
      lines: [`Thanks for your order. Your order number is <b>${esc(o.no)}</b>.`,
        'We’ll email you to arrange payment and confirm your order.'],
    },
    paid: {
      subject: `Order ${o.no} paid`,
      title: 'Paid',
      lines: [`We’ve received your payment for order <b>${esc(o.no)}</b>. We’ll email you again when it’s despatched.`],
    },
    desp: {
      subject: `Order ${o.no} despatched`,
      title: 'Despatched',
      lines: [`Your order <b>${esc(o.no)}</b> has been despatched.`,
        t ? (tu ? `Royal Mail tracking number: <a href="${tu}" style="color:${C.redText}">${esc(t)}</a>` : `Tracking: ${esc(t)}`) : ''].filter(Boolean),
    },
    canc: {
      subject: `Order ${o.no} cancelled`,
      title: 'Cancelled',
      lines: [`Your order <b>${esc(o.no)}</b> has been cancelled.`,
        'If you didn’t expect this, or you’ve already paid, just reply to this email.'],
    },
  }[kind]

  const table = rows(o.order).map(([a, b, bold]) =>
    `<tr><td style="padding:8px 0;border-top:1px solid ${C.line};${bold ? 'font-weight:bold;' : ''}">${esc(a)}</td>` +
    `<td align="right" style="padding:8px 0 8px 16px;border-top:1px solid ${C.line};white-space:nowrap;${bold ? 'font-weight:bold;' : ''}">${esc(b)}</td></tr>`).join('')
  const addr = [o.address.replace(/\s*\n\s*/g, ', '), o.country].filter(Boolean).join(', ')
  const p = (s: string) => `<p style="margin:0 0 14px">${s}</p>`
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="dark"><title>${esc(copy.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:${C.card};border:1px solid ${C.line}">
<tr><td style="padding:20px 24px;border-bottom:3px solid ${C.red};font:bold 18px ${FONT};color:${C.text}"><a href="${site}/" style="color:${C.text};text-decoration:none"><img src="${site}/images/email-logo.png" width="300" height="32" alt="Red Star Seed Supply" style="display:block;border:0;width:300px;max-width:100%;height:auto"></a></td></tr>
<tr><td style="padding:24px;color:${C.text};font:15px/1.6 ${FONT}">
<h1 style="margin:0 0 16px;font:bold 18px ${FONT};color:${C.redText};text-transform:uppercase;letter-spacing:.5px">${copy.title}</h1>
${p(esc(hi))}${copy.lines.map(p).join('')}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;color:${C.text};font:14px/1.5 ${FONT};border-bottom:1px solid ${C.line}">${table}</table>
${addr ? p(`<span style="color:${C.dim}">Deliver to:</span> ${esc(addr)}`) : ''}
${acct ? p(`You can follow this order in <a href="${site}/account" style="color:${C.redText}">your account</a>.`) : ''}
${kind === 'canc' ? '' : p('Any questions? Just reply to this email.')}
</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid ${C.line};color:${C.dim};font:12px/1.5 ${FONT}">Red Star Seed Supply · <a href="mailto:hello@redstarseedsupply.com" style="color:${C.dim}">hello@redstarseedsupply.com</a></td></tr>
</table></td></tr></table></body></html>`

  const strip = (s: string) => s.replace(/<a href="([^"]+)"[^>]*>([^<]*)<\/a>/g, '$2 ($1)').replace(/<[^>]+>/g, '')
  const text = [copy.title.toUpperCase(), '', hi, '', ...copy.lines.map(strip).flatMap(l => [l, '']),
    ...rows(o.order).map(([a, b]) => b ? `${a}  ${b}` : a), '',
    addr ? `Deliver to: ${addr}` : '', acct ? `Follow this order in your account: ${site}/account` : '',
    kind === 'canc' ? '' : 'Any questions? Just reply to this email.', '', 'Red Star Seed Supply · hello@redstarseedsupply.com'].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n')
  return { subject: copy.subject, html, text }
}
