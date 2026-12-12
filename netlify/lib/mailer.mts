// Sends mail through iCloud's outgoing server as hello@redstarseedsupply.com.
// SMTP_USER = the Apple Account's @icloud.com address, SMTP_PASS = an app-specific password (both set on the Netlify project).
import nodemailer from 'nodemailer'
import type { Mail } from './email.mts'

const FROM = 'hello@redstarseedsupply.com'

export async function sendMail(to: string, mail: Mail) {
  const user = Netlify.env.get('SMTP_USER')
  const pass = Netlify.env.get('SMTP_PASS')
  if (!user || !pass) throw new Error('Email is not set up (SMTP_USER / SMTP_PASS missing)')
  const transport = nodemailer.createTransport({
    host: 'smtp.mail.me.com', port: 587, secure: false, requireTLS: true, auth: { user, pass },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  })
  await transport.sendMail({
    from: { name: 'Red Star Seed Supply', address: FROM }, replyTo: FROM, to,
    subject: mail.subject, text: mail.text, html: mail.html,
  })
}
