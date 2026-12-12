// The IMAP client against a mock server that speaks the parts of RFC 3501 this skill
// uses. Drafting was ported from code that has written tens of thousands of real
// drafts; the READING paths are new, and this is what proves them: {n} literal framing,
// RFC 2047 headers, quoted-printable and base64 bodies, multipart, and that EXAMINE and
// BODY.PEEK are what get used rather than SELECT and BODY.
//
// Run: node --test "tests/*.test.mjs"
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPTS = join(dirname(dirname(fileURLToPath(import.meta.url))), 'skill', 'scripts')

/* A message with everything that has broken a naive client before. */
const SUBJECT_RAW = '=?UTF-8?B?UmU6IGEgcXVvdGUgcGxlYXNlIPCfkYs=?='
const BODY_QP = 'Hi there,\r\n\r\nHow much would this cost =E2=80=93 roughly?\r\n\r\nThanks,\r\nJo'
const MSG = [
  'Date: Mon, 1 Dec 2026 09:14:00 +0000',
  'From: "Jo Fields" <jo@fieldandform.test>',
  'To: tom@vargaweb.test',
  `Subject: ${SUBJECT_RAW}`,
  'Message-ID: <abc123@fieldandform.test>',
  'In-Reply-To: <pitch1@vargaweb.test>',
  'MIME-Version: 1.0',
  'Content-Type: text/plain; charset=utf-8',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  BODY_QP
].join('\r\n')

const HEADERS_ONLY = MSG.slice(0, MSG.indexOf('\r\n\r\n') + 4)

const appended = []
const sockets = new Set()
let server, port, lastSelect

/**
 * Per-connection state. A first version kept the read buffer and the current socket in
 * module globals, which deadlocked as soon as a second connection existed: one socket's
 * bytes were parsed against another's buffer and the APPEND handler detached a listener
 * that belonged to a different connection.
 */
function serve(sock) {
  sockets.add(sock)
  sock.setEncoding('latin1')
  sock.on('error', () => {})
  sock.on('close', () => sockets.delete(sock))
  sock.write('* OK mock IMAP ready\r\n')

  let buf = ''
  let awaitingLiteral = null      // { n, tag, mailbox, flags, got }

  const send = (s2) => sock.write(s2 + '\r\n')

  const onData = (d) => {
    buf += d
    for (;;) {
      if (awaitingLiteral) {
        const need = awaitingLiteral.n - Buffer.byteLength(awaitingLiteral.got, 'latin1')
        if (Buffer.byteLength(buf, 'latin1') < need) return
        awaitingLiteral.got += buf.slice(0, need)
        buf = buf.slice(need)
        appended.push({ raw: awaitingLiteral.got, flags: awaitingLiteral.flags, mailbox: awaitingLiteral.mailbox })
        send(`${awaitingLiteral.tag} OK [APPENDUID 1 9] APPEND completed`)
        awaitingLiteral = null
        if (buf.startsWith('\r\n')) buf = buf.slice(2)   // the trailing CRLF after the literal
        continue
      }
      const i = buf.indexOf('\r\n')
      if (i < 0) return
      const line = buf.slice(0, i)
      buf = buf.slice(i + 2)
      const [tag, cmd, ...rest] = line.split(' ')
      const up = (cmd || '').toUpperCase()

      if (up === 'LOGIN') {
        send(/wrongpass/.test(line) ? `${tag} NO [AUTHENTICATIONFAILED] Invalid credentials` : `${tag} OK LOGIN completed`)
      } else if (up === 'LIST') {
        send('* LIST (\\HasNoChildren) "/" "INBOX"')
        send('* LIST (\\HasNoChildren \\Drafts) "/" "[Gmail]/Drafts"')
        send('* LIST (\\HasNoChildren \\Sent) "/" "[Gmail]/Sent Mail"')
        send('* LIST (\\HasNoChildren \\All) "/" "[Gmail]/All Mail"')
        send(`${tag} OK LIST completed`)
      } else if (up === 'SELECT') {
        lastSelect = 'SELECT'
        send(`${tag} OK [READ-WRITE] SELECT completed`)
      } else if (up === 'EXAMINE') {
        lastSelect = 'EXAMINE'
        send('* 1 EXISTS')
        send(`${tag} OK [READ-ONLY] EXAMINE completed`)
      } else if (up === 'SEARCH') {
        if (/TO "nobody@example\.test"/i.test(line)) send('* SEARCH')
        else send('* SEARCH 1')
        send(`${tag} OK SEARCH completed`)
      } else if (up === 'FETCH') {
        if (!/BODY\.PEEK/.test(line)) { send(`${tag} BAD this server only serves BODY.PEEK`); continue }
        const whole = /BODY\.PEEK\[\]/.test(line)
        const payload = whole ? MSG : HEADERS_ONLY
        const attr = whole ? 'BODY[]' : 'BODY[HEADER.FIELDS (DATE FROM TO SUBJECT MESSAGE-ID IN-REPLY-TO REFERENCES)]'
        send(`* 1 FETCH (UID 4242 FLAGS (\\Seen) ${attr} {${Buffer.byteLength(payload, 'utf8')}}`)
        sock.write(payload, 'latin1')
        send(')')
        send(`${tag} OK FETCH completed`)
      } else if (up === 'APPEND') {
        const n = Number((line.match(/\{(\d+)\}/) || [])[1])
        const flags = (line.match(/\(([^)]*)\)\s*\{/) || [, ''])[1]
        awaitingLiteral = { n, tag, mailbox: rest[0], flags, got: '' }
        send('+ Ready for literal data')
      } else if (up === 'LOGOUT') {
        send('* BYE')
        send(`${tag} OK LOGOUT completed`)
      } else {
        send(`${tag} BAD unknown command ${up}`)
      }
    }
  }
  sock.on('data', onData)
}

let Imap, parseHeaders, plainBody, decodeHeader, addr

before(async () => {
  ;({ Imap, parseHeaders, plainBody, decodeHeader, addr } = await import(join(SCRIPTS, 'imap.mjs')))
  server = createServer(serve)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  port = server.address().port
})

// Destroy any socket still open: server.close() waits for connections to end, so a
// stray one keeps the test process alive forever (node:test has no default timeout).
after(() => {
  for (const s2 of sockets) s2.destroy()
  server?.close()
})

const open = async () => {
  const c = new Imap({ host: '127.0.0.1', port, secure: false })
  await c.connect()
  await c.login('tom@vargaweb.test', 'rightpass')
  return c
}

test('connects, logs in, and finds the special folders', async () => {
  const c = await open()
  assert.equal(await c.drafts(), '[Gmail]/Drafts')
  assert.equal(await c.special('Sent'), '[Gmail]/Sent Mail')
  assert.equal(await c.special('All'), '[Gmail]/All Mail')
  await c.logout()
})

test('a rejected password surfaces as an IMAP error', async () => {
  const c = new Imap({ host: '127.0.0.1', port, secure: false })
  await c.connect()
  await assert.rejects(() => c.login('tom@vargaweb.test', 'wrongpass'), /AUTHENTICATIONFAILED|Invalid credentials/)
  await c.logout()
})

test('reading uses EXAMINE, not SELECT, so nothing can be modified', async () => {
  const c = await open()
  lastSelect = null
  await c.searchRaw('INBOX', 'ALL')
  assert.equal(lastSelect, 'EXAMINE')
  await c.logout()
})

test('hasMailTo answers both ways round', async () => {
  const c = await open()
  assert.equal(await c.hasMailTo('[Gmail]/Sent Mail', 'jo@fieldandform.test'), true)
  assert.equal(await c.hasMailTo('[Gmail]/Sent Mail', 'nobody@example.test'), false)
  assert.equal(await c.hasMailTo('', 'jo@fieldandform.test'), false, 'a missing mailbox is not a match')
  await c.logout()
})

test('fetchHeaders frames the {n} literal and decodes the headers', async () => {
  const c = await open()
  const [h] = await c.fetchHeaders('INBOX', [1])
  assert.equal(h.seq, 1)
  assert.equal(h.uid, 4242)
  assert.match(h.flags, /\\Seen/)
  assert.equal(h.headers.subject, 'Re: a quote please 👋', 'RFC 2047 base64 subject decoded')
  assert.equal(h.headers['in-reply-to'], '<pitch1@vargaweb.test>')
  assert.equal(addr(h.headers.from).email, 'jo@fieldandform.test')
  assert.equal(addr(h.headers.from).name, 'Jo Fields')
  await c.logout()
})

test('fetchMessage returns the whole message and the body decodes', async () => {
  const c = await open()
  const raw = await c.fetchMessage('INBOX', 1)
  assert.ok(raw.includes('Message-ID: <abc123@fieldandform.test>'))
  const body = plainBody(raw)
  assert.equal(body, 'Hi there,\n\nHow much would this cost – roughly?\n\nThanks,\nJo',
    'quoted-printable decoded, including the multi-byte en dash')
  await c.logout()
})

test('a reply is classified as a price ask from the decoded text', async () => {
  const { classify } = await import(join(SCRIPTS, 'read-mail.mjs'))
  const c = await open()
  const raw = await c.fetchMessage('INBOX', 1)
  const [h] = await c.fetchHeaders('INBOX', [1])
  assert.equal(classify(h.headers.subject, plainBody(raw)), 'price_ask')
  await c.logout()
})

test('append writes into Drafts with the \\Draft flag and never into Sent', async () => {
  const { mime } = await import(join(SCRIPTS, 'draft.mjs'))
  const c = await open()
  const box = await c.drafts()
  const raw = mime({
    fromName: 'Tom Varga', fromEmail: 'tom@vargaweb.test', to: 'jo@fieldandform.test',
    subject: 'the page title on fieldandform.test', text: 'Hi Jo,\n\nOne thing I noticed.\n\nBest,\nTom Varga'
  })
  await c.append(box, raw)
  await c.logout()

  assert.equal(appended.length, 1)
  const a = appended[0]
  assert.match(a.flags, /\\Draft/, 'the \\Draft flag is always set')
  assert.ok(!/\\Sent/i.test(a.flags))
  assert.match(a.mailbox, /Drafts/, 'and it goes to Drafts, never to Sent')
  assert.match(a.raw, /^From: "Tom Varga" <tom@vargaweb\.test>/m)
  assert.match(a.raw, /Content-Transfer-Encoding: base64/)
  // the body survives the round trip
  const body = plainBody(Buffer.from(a.raw, 'latin1').toString('utf8'))
  assert.equal(body, 'Hi Jo,\n\nOne thing I noticed.\n\nBest,\nTom Varga')
})

test('a non-ASCII subject and body survive the round trip', async () => {
  const { mime } = await import(join(SCRIPTS, 'draft.mjs'))
  const c = await open()
  await c.append(await c.drafts(), mime({
    fromName: 'Tomás Varga', fromEmail: 'tom@vargaweb.test', to: 'jose@café.test',
    subject: 'sobre café y diseño 👋', text: 'Hola José,\n\n¿Qué tal? – una cosa.\n\nSaludos,\nTomás'
  }))
  await c.logout()
  const a = appended.at(-1)
  const utf8 = Buffer.from(a.raw, 'latin1').toString('utf8')
  assert.match(utf8, /^Subject: =\?UTF-8\?B\?/m, 'the subject is RFC 2047 encoded')
  assert.equal(decodeHeader(utf8.match(/^Subject: (.*)$/m)[1]), 'sobre café y diseño 👋')
  assert.equal(plainBody(utf8), 'Hola José,\n\n¿Qué tal? – una cosa.\n\nSaludos,\nTomás')
})

test('a multipart message falls back through text/plain then html', () => {
  const multipart = [
    'Content-Type: multipart/alternative; boundary="b1"', '', '--b1',
    'Content-Type: text/plain; charset=utf-8', '', 'the plain part', '', '--b1',
    'Content-Type: text/html; charset=utf-8', '', '<p>the html part</p>', '', '--b1--'
  ].join('\r\n')
  assert.equal(plainBody(multipart), 'the plain part')

  const htmlOnly = [
    'Content-Type: multipart/alternative; boundary="b2"', '', '--b2',
    'Content-Type: text/html; charset=utf-8', '', '<p>Hi,</p><p>how much?</p>', '', '--b2--'
  ].join('\r\n')
  assert.equal(plainBody(htmlOnly), 'Hi,\n\nhow much?')
})

test('parseHeaders unfolds continuation lines', () => {
  const h = parseHeaders('Subject: a long subject\r\n  continued on the next line\r\nTo: a@b.test\r\n')
  assert.equal(h.subject, 'a long subject continued on the next line')
  assert.equal(h.to, 'a@b.test')
})

/* A failed LOGIN must produce advice that is true for the server that refused it.
 * The strings below are verbatim what each provider returned on 2026-12-09. */
test('a provider that requires OAuth2 is not reported as a bad password', async () => {
  const { explainLoginFailure } = await import(join(SCRIPTS, 'accounts.mjs'))
  const { ImapError } = await import(join(SCRIPTS, 'imap.mjs'))

  const ms = explainLoginFailure('outlook.office365.com', new ImapError('Basic authentication is disabled.'))
  assert.match(ms, /OAuth2/, 'it must name the real cause')
  assert.doesNotMatch(ms, /apppasswords/, 'it must not send a Microsoft user to create a Google app password')
  assert.doesNotMatch(ms, /2-Step/, 'nor to turn on Google 2SV')

  // The same wrong advice would be given for a LOGINDISABLED capability.
  assert.match(explainLoginFailure('mail.example', new ImapError('LOGINDISABLED')), /OAuth2/)

  // A genuinely wrong password still gets the app-password instructions.
  for (const [host, msg] of [
    ['imap.gmail.com', '[AUTHENTICATIONFAILED] Invalid credentials (Failure)'],
    ['imap.fastmail.com', 'Incorrect username, password or access token.'],
    ['imap.mail.me.com', '[AUTHENTICATIONFAILED] Authentication Failed'],
    ['imap.zoho.com', '[AUTHENTICATIONFAILED] Invalid credentials(Failure)'],
    ['imap.mail.yahoo.com', '[AUTHENTICATIONFAILED] LOGIN Invalid credentials']
  ]) {
    const out = explainLoginFailure(host, new ImapError(msg))
    assert.match(out, /app password/, `${host}: a wrong password should say so`)
    assert.doesNotMatch(out, /OAuth2/, `${host}: this provider does accept a password`)
  }

  // Anything else is reported as itself rather than guessed at.
  assert.match(explainLoginFailure('mail.example', new Error('socket hang up')), /sign-in failed \(socket hang up\)/)
})
