// Variant selection and batch-repetition measurement.
//
// The problem this solves: drafting a whole remainder lands most of it on one pitch
// angle, and with one template per angle that is a batch of near-identical bodies
// leaving a handful of inboxes that share a sending reputation. Stratifying a batch
// across angles only protects you while the batch is smaller than the pool.
//
// So every slot in a pitch carries three or more wordings of the same verified claim,
// and the one a prospect gets is chosen by a checksum of their own key, salted per slot:
//
//   - a checksum, not a random pick, so a rerun gives the same prospect the same copy
//   - crc32, not JavaScript's string hashing or Python's hash(), which is salted per
//     process: the same lead got different copy on a rerun, which is how a duplicate
//     draft stops looking like a duplicate
//   - salted per slot, so the opener somebody gets is uncorrelated with their close.
//     Unsalted, three variants of five slots give three distinct emails rather than 243.
//
// Variants are rewordings of a claim the research already verified. They are never new
// claims. A variant that says something you did not check is a lie with a hash in front
// of it.

const TABLE = (() => {
  const t = new Int32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[i] = c
  }
  return t
})()

/** CRC-32 (IEEE), byte-identical to Python's zlib.crc32 on the same UTF-8 bytes. */
export function crc32(str) {
  const b = Buffer.from(String(str), 'utf8')
  let c = -1
  for (let i = 0; i < b.length; i++) c = (c >>> 8) ^ TABLE[(c ^ b[i]) & 0xff]
  return (c ^ -1) >>> 0
}

/** Stable index into n variants for this key and slot. */
export const vindex = (key, slot, n) => (n > 0 ? crc32(`${slot}|${String(key || '').toLowerCase()}`) % n : 0)

/** The chosen variant. */
export const vpick = (key, slot, variants) =>
  Array.isArray(variants) && variants.length ? variants[vindex(key, slot, variants.length)] : ''

/**
 * Fill {token} placeholders from `fields`.
 * Fails loudly on a token with no value, because the alternatives are both worse: a
 * literal "{name}" in a cold email, or the word "undefined" where a fact should be.
 */
export function render(template, fields) {
  const missing = []
  const out = String(template).replace(/\{(\w+)\}/g, (_, k) => {
    const v = fields[k]
    if (v === undefined || v === null || String(v).trim() === '') { missing.push(k); return `{${k}}` }
    return String(v)
  })
  if (missing.length) throw new Error(`no value for ${missing.map((m) => `{${m}}`).join(', ')} — drop the lead or pick a variant that does not need it`)
  return out
}

/**
 * How repetitive is this batch, really?
 *
 * Strip out everything that varies by lead, then count the distinct remainders. Roughly
 * one skeleton per message is healthy; a few hundred messages across a single skeleton is
 * a fingerprint, and has to be redrafted. Run this before drafting, every time: the maths
 * promises diversity and only this measures it.
 */
export function fingerprint(messages, { threshold = 0.6 } = {}) {
  const skeleton = (m) => {
    let t = `${m.subject || ''}\n${m.body || ''}`
    for (const v of [m.to, m.name, m.company, m.domain, m.persona, m.signer].filter(Boolean)) {
      t = t.split(v).join('~')
    }
    return t
      .replace(/"[^"]{3,}"/g, '"~"')          // quoted strings from their own page
      .replace(/\b[\d,]{3,}\b/g, '~')         // counts, years, figures
      .replace(/^(Hi|Hello|Hey|Dear)[^,\n]*,/gm, 'Hi ~,')
      .replace(/\b[\w.+-]+@[\w.-]+\b/g, '~')  // addresses
      .replace(/\s+/g, ' ')
      .trim()
  }
  const counts = new Map()
  for (const m of messages) {
    const k = skeleton(m)
    counts.set(k, (counts.get(k) || 0) + 1)
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1])
  const distinct = counts.size
  const total = messages.length
  const worst = sorted[0]?.[1] || 0
  const ratio = total ? distinct / total : 1
  return {
    messages: total,
    distinctSkeletons: distinct,
    ratio: Number(ratio.toFixed(3)),
    mostRepeatedUsed: worst,
    healthy: total === 0 || (ratio >= threshold && worst <= Math.max(3, Math.ceil(total * 0.1))),
    verdict: total === 0
      ? 'nothing to measure'
      : ratio >= threshold
        ? `ok: ${distinct} distinct shapes across ${total} messages`
        : `too repetitive: ${distinct} shapes across ${total} messages, worst reused ${worst} times. Add variants or split the batch across more angles before drafting.`,
    examples: sorted.slice(0, 3).map(([k, n]) => ({ used: n, skeleton: k.slice(0, 180) }))
  }
}
