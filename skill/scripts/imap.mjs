// Minimal IMAP client: no dependencies, so nothing can go missing on any machine.
//
// Ported from a production drafter that has written tens of thousands of real drafts.
// Everything here is either read-only or an APPEND into Drafts. There is no SMTP in
// this file, this directory, or this repository, and `doctor.mjs` proves it on demand.
//
// Capabilities, in the order the workflow needs them:
//   connect / login / logout          sign in with an app password
//   boxes / special / drafts          find the Drafts, Sent, Inbox folders
//   searchRaw / hasMailTo             has this inbox written to this address before
//   fetchHeaders / fetchMessage       read mail: headers, then one full message
//   append                            write a draft. The only write this file can do.

import { connect as netConnect } from 'node:net'
import { connect as tlsConnect } from 'node:tls'

export class ImapError extends Error {}

export class Imap {
  constructor(opts = {}) {
    this.opts = { host: 'imap.gmail.com', port: 993, secure: true, timeoutMs: 20000, ...opts }
    this.buf = ''
    this.waiters = []
    this.tag = 0
    this.closedErr = null
    this.sock = null
    this.capabilities = ''
  }

  async connect() {
    const { host, port, secure, timeoutMs } = this.opts
    this.sock = await new Promise((resolve, reject) => {
      const s = secure === false ? netConnect({ host, port }) : tlsConnect({ host, port, servername: host })
      const timer = setTimeout(() => {
        s.destroy()
        reject(new Error(`timed out connecting to ${host}:${port}`))
      }, timeoutMs)
      s.once(secure === false ? 'connect' : 'secureConnect', () => { clearTimeout(timer); resolve(s) })
      s.once('error', (e) => { clearTimeout(timer); reject(e) })
    })
    // latin1 keeps one byte per character, so {n} literal byte counts stay exact.
    this.sock.setEncoding('latin1')
    this.sock.setTimeout(180000, () => this.sock?.destroy(new Error('IMAP connection timed out')))
    this.sock.on('data', (d) => { this.buf += d; this.wake() })
    const end = (e) => { this.closedErr = e ?? new Error('IMAP connection closed'); this.wake() }
    this.sock.on('error', end)
    this.sock.on('close', () => end())
    const greeting = await this.line()
    if (!/^\* (OK|PREAUTH)/i.test(greeting)) {
      throw new Error(`unexpected IMAP greeting: ${greeting.slice(0, 120)}`)
    }
    this.capabilities = greeting
  }

  wake() { const w = this.waiters; this.waiters = []; for (const f of w) f() }

  async line() {
    for (;;) {
      const i = this.buf.indexOf('\r\n')
      if (i >= 0) {
        const l = this.buf.slice(0, i)
        this.buf = this.buf.slice(i + 2)
        return l
      }
      if (this.closedErr) throw this.closedErr
      await new Promise((r) => this.waiters.push(r))
    }
  }

  /** Exactly n bytes, for a {n} literal. */
  async bytes(n) {
    for (;;) {
      if (this.buf.length >= n) {
        const out = this.buf.slice(0, n)
        this.buf = this.buf.slice(n)
        return out
      }
      if (this.closedErr) throw this.closedErr
      await new Promise((r) => this.waiters.push(r))
    }
  }

  write(s) {
    if (!this.sock) throw new Error('not connected')
    this.sock.write(s, 'latin1')
  }

  /**
   * Send a command, collect untagged responses, resolve on the tagged reply.
   *
   * A `{n}` literal at the end of an untagged line is read as exactly n bytes and kept
   * SEPARATE, in `this.literals`, rather than spliced back into the line. Splicing was
   * the first implementation and it was wrong: the payload then sits inside the response
   * line, so any attempt to find where the attributes end lands somewhere inside the
   * message and parses a header out of the FETCH response itself. A mock server caught
   * it producing a header named "1 fetch (uid 7 flags (\seen) body[header] subject".
   *
   * `literals` is reset per command and each entry records which untagged line it
   * belonged to, so a multi-message FETCH stays unambiguous.
   */
  async command(cmd, onContinue) {
    const t = `A${++this.tag}`
    this.write(`${t} ${cmd}\r\n`)
    const untagged = []
    this.literals = []
    for (;;) {
      let l = await this.line()
      if (l.startsWith('+') && onContinue) { onContinue(); continue }
      if (l.startsWith(`${t} `)) {
        const rest = l.slice(t.length + 1)
        if (/^OK/i.test(rest)) return untagged
        throw new ImapError(rest.replace(/^(NO|BAD)\s*/i, '').trim() || rest)
      }
      const lit = l.match(/\{(\d+)\}$/)
      if (lit) {
        const payload = await this.bytes(Number(lit[1]))
        const tail = await this.line()   // the ")" or any remaining attributes
        this.literals.push({ index: untagged.length, payload })
        l = l.slice(0, lit.index) + tail
      }
      untagged.push(l)
    }
  }

  login(user, pass) { return this.command(`LOGIN ${q(user)} ${q(pass)}`) }

  async boxes() {
    const lines = await this.command('LIST "" "*"')
    return lines
      .map((l) => l.match(/^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (.+)$/i))
      .filter(Boolean)
      .map((m) => ({ flags: m[1], name: unq(m[2].trim()) }))
  }

  /** A mailbox by RFC 6154 special-use flag (Drafts, Sent, All, Trash), or ''. */
  async special(flagName) {
    this._boxes ||= await this.boxes()
    return this._boxes.find((x) => new RegExp(`\\\\${flagName}\\b`, 'i').test(x.flags))?.name || ''
  }

  async drafts() {
    this._boxes ||= await this.boxes()
    const hit = this._boxes.find((x) => /\\Drafts\b/i.test(x.flags))
      ?? this._boxes.find((x) => /(^|\/)drafts?$/i.test(x.name))
    if (!hit) throw new Error('could not find the Drafts folder on this account')
    return hit.name
  }

  /** EXAMINE is the read-only SELECT: it cannot change a flag by accident. */
  async examine(mailbox) {
    const lines = await this.command(`EXAMINE ${q(mailbox)}`)
    const exists = lines.map((l) => l.match(/^\* (\d+) EXISTS/)).find(Boolean)
    return { exists: exists ? Number(exists[1]) : 0 }
  }

  /** Message sequence numbers matching an IMAP search, newest last. */
  async searchRaw(mailbox, criteria) {
    if (!mailbox) return []
    await this.examine(mailbox)
    const lines = await this.command(`SEARCH ${criteria}`)
    const hit = lines.map((l) => l.match(/^\* SEARCH(.*)$/i)).find(Boolean)
    if (!hit) return []
    return hit[1].trim().split(/\s+/).filter(Boolean).map(Number)
  }

  /**
   * Has this inbox ever written to `email`?
   *
   * SEARCH TO, per address. A bulk FETCH of every header and a local comparison was
   * tried first and silently missed 19 known drafts, because Gmail does not return a
   * header for every message in one go. Ask the server the question instead.
   */
  async hasMailTo(mailbox, email) {
    if (!mailbox) return false
    const n = await this.searchRaw(mailbox, `TO ${q(email)}`)
    return n.length > 0
  }

  /** Header blocks for the given sequence numbers. Read-only. */
  async fetchHeaders(mailbox, seqs, fields = ['DATE', 'FROM', 'TO', 'SUBJECT', 'MESSAGE-ID', 'IN-REPLY-TO', 'REFERENCES']) {
    if (!seqs.length) return []
    await this.examine(mailbox)
    const out = []
    for (const chunk of chunks(seqs, 40)) {
      const lines = await this.command(
        `FETCH ${chunk.join(',')} (UID FLAGS BODY.PEEK[HEADER.FIELDS (${fields.join(' ')})])`
      )
      // Pair each literal with the response line it arrived on: that line carries the
      // sequence number, the UID and the flags, and the literal is the header block.
      for (const { index, payload } of this.literals) {
        const l = lines[index] || ''
        const m = l.match(/^\* (\d+) FETCH /)
        if (!m) continue
        const uid = (l.match(/UID (\d+)/) || [])[1]
        const flags = (l.match(/FLAGS \(([^)]*)\)/) || [, ''])[1]
        out.push({ seq: Number(m[1]), uid: uid ? Number(uid) : null, flags, headers: parseHeaders(payload) })
      }
    }
    return out
  }

  /** One whole message, raw. BODY.PEEK never sets \Seen, so reading changes nothing. */
  async fetchMessage(mailbox, seq) {
    await this.examine(mailbox)
    await this.command(`FETCH ${seq} (UID BODY.PEEK[])`)
    const lit = this.literals[0]
    return lit ? Buffer.from(lit.payload, 'latin1').toString('utf8') : ''
  }

  /**
   * APPEND a raw RFC 5322 message into a mailbox as a draft.
   * This is the only write in the client, and \Draft is always set: an APPEND into
   * Drafts is not a send, and no code path here can reach a sending server.
   */
  async append(mailbox, raw) {
    const msg = String(raw).replace(/\r?\n/g, '\r\n')
    const bytes = Buffer.byteLength(msg, 'utf8')
    const payload = Buffer.from(msg, 'utf8').toString('latin1')
    await this.command(`APPEND ${q(mailbox)} (\\Draft \\Seen) {${bytes}}`, () => this.write(`${payload}\r\n`))
  }

  async logout() {
    try { if (this.sock && !this.closedErr) await this.command('LOGOUT') } catch { /* ignore */ }
    finally { this.sock?.destroy(); this.sock = null }
  }
}

export const q = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
const unq = (s) => (s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/\\(["\\])/g, '$1') : s)
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

/**
 * RFC 2047 decoding. Gmail stores a subject carrying an emoji or an accent as
 * =?UTF-8?B?...?=, so a plain-text test against the raw header never matches. One
 * undecoded "Re:" was enough to make an audit read a warm reply as a cold email.
 */
export function decodeHeader(v) {
  return String(v || '').replace(
    /=\?([^?]+)\?([bBqQ])\?([^?]*)\?=(\s*(?==\?))?/g,
    (_, cs, enc, text) => {
      try {
        if (enc.toLowerCase() === 'b') return Buffer.from(text, 'base64').toString(charset(cs))
        const bytes = text.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (__, h) => String.fromCharCode(parseInt(h, 16)))
        return Buffer.from(bytes, 'latin1').toString(charset(cs))
      } catch { return text }
    }
  )
}

const charset = (cs) => (/utf-?8/i.test(cs) ? 'utf8' : /8859-1|ascii/i.test(cs) ? 'latin1' : 'utf8')

/** Unfold continuation lines, then split on the first colon. Decodes as it goes. */
export function parseHeaders(block) {
  const text = Buffer.from(String(block), 'latin1').toString('utf8').replace(/\r\n[ \t]+/g, ' ')
  const out = {}
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i <= 0) continue
    const k = line.slice(0, i).trim().toLowerCase()
    const v = decodeHeader(line.slice(i + 1).trim())
    out[k] = out[k] ? `${out[k]}, ${v}` : v
  }
  return out
}

/**
 * The text/plain part of a raw message, quoted-printable and base64 decoded, with line
 * endings normalised to \n.
 *
 * The normalisation is not cosmetic. Mail servers store CRLF, and a base64 body decodes
 * back to CRLF even when the raw message has already been normalised, so a check written
 * against \n silently passes every message. That cost a whole audit pass once: it
 * reported every draft as correct because none of its patterns could ever match.
 */
export function plainBody(raw) {
  const text = String(raw).replace(/\r\n/g, '\n')
  const split = text.indexOf('\n\n')
  const head = split < 0 ? text : text.slice(0, split)
  const body = split < 0 ? '' : text.slice(split + 2)
  const ctype = (head.match(/^content-type:\s*([^\n]*)/im) || [, ''])[1]
  const boundary = (ctype.match(/boundary="?([^";\n]+)"?/i) || [])[1]

  const clean = (s2) => String(s2).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()

  if (boundary) {
    for (const part of body.split(`--${boundary}`)) {
      if (!/content-type:\s*text\/plain/i.test(part)) continue
      const i = part.indexOf('\n\n')
      if (i < 0) continue
      return clean(decodeBody(part.slice(0, i), part.slice(i + 2)))
    }
    // no text/plain part: fall back to the first text/html, stripped
    for (const part of body.split(`--${boundary}`)) {
      if (!/content-type:\s*text\/html/i.test(part)) continue
      const i = part.indexOf('\n\n')
      if (i < 0) continue
      return clean(stripHtml(decodeBody(part.slice(0, i), part.slice(i + 2))))
    }
    return ''
  }
  const out = decodeBody(head, body)
  return clean(/text\/html/i.test(ctype) ? stripHtml(out) : out)
}

function decodeBody(head, body) {
  const enc = (head.match(/^content-transfer-encoding:\s*([^\s;]+)/im) || [, '7bit'])[1].toLowerCase()
  const cs = charset((head.match(/charset="?([^";\s]+)"?/i) || [, 'utf-8'])[1])
  if (enc === 'base64') return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString(cs)
  if (enc === 'quoted-printable') {
    const bytes = body.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    return Buffer.from(bytes, 'latin1').toString(cs)
  }
  return Buffer.from(body, 'latin1').toString(cs)
}

/**
 * Enough HTML stripping to read a reply that arrived with no text/plain part, which is
 * most mail from a phone or a webmail client. A block close becomes a blank line rather
 * than a single newline, so paragraphs stay paragraphs: two <p> elements running
 * together as one line changes where a sentence appears to end, and these are the
 * messages Claude reads to decide what a prospect is asking for.
 */
const stripHtml = (s) => String(s)
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|div|tr|li|h[1-6]|blockquote)>/gi, '\n\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\n{3,}/g, '\n\n')

/** One address out of a From/To header: {name, email}. */
export function addr(v) {
  const s = decodeHeader(v)
  const m = s.match(/<([^>]+)>/)
  const email = (m ? m[1] : s).trim().toLowerCase()
  const name = (m ? s.slice(0, m.index) : '').trim().replace(/^"|"$/g, '')
  return { name, email }
}
