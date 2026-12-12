/**
 * Add upload history to scout leads, so yt_gate.py can apply the "very active" bar.
 *
 * The scout records one upload: the video that surfaced the channel. That is enough to
 * say "posted something this year" and not enough to say "is working right now", which
 * is what the 2026-12-08 rule asks for. This reads the channel's Videos tab and counts.
 *
 *   node activity.mjs --in leads.json --out leads-activity.json [--limit 400]
 *
 * Adds per lead: channel_id, uploads_lifetime, uploads_12mo, days_since_upload,
 * channel_age_days, channel_description.
 * Free: YouTube's own InnerTube API through youtubei.js. No key, no quota, no AI cost.
 * Never touches the sign-in/captcha business-email button.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { Innertube } from 'youtubei.js'

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`)
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : d
}
const inPath = arg('in')
const outPath = arg('out')
const limit = Number(arg('limit', '500'))
if (!inPath || !outPath) {
  console.error('usage: node activity.mjs --in leads.json --out leads-activity.json [--limit 500]')
  process.exit(1)
}

/**
 * "5 days ago" / "2 years ago" / "2mo ago" / "3w ago" -> days. Null when unparseable.
 * The abbreviated forms matter: the Videos tab writes "2mo ago", and a parser that only
 * understood "month" returned null for every video, which made uploads_12mo 0 for every
 * channel and would have failed the activity bar for everybody.
 */
const daysAgo = (s) => {
  if (!s) return null
  const t = String(s)
  const m = t.match(/(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|wks?|months?|mo|years?|yrs?)\b/i)
  if (!m) return /just now|moments? ago/i.test(t) ? 0 : null
  const n = Number(m[1])
  const u = m[2].toLowerCase()
  const per =
    /^(seconds?|secs?)$/.test(u) ? 1 / 86400 :
    /^(minutes?|mins?)$/.test(u) ? 1 / 1440 :
    /^(hours?|hrs?)$/.test(u) ? 1 / 24 :
    /^days?$/.test(u) ? 1 :
    /^(weeks?|wks?)$/.test(u) ? 7 :
    /^(months?|mo)$/.test(u) ? 30.44 :
    365.25
  return Math.round(n * per)
}

/**
 * The published string, wherever this renderer put it. The Videos tab returns LockupView
 * items whose legacy `published` field is gone; the date is a metadata part reading
 * "2mo ago", alongside the view count. Taking the LAST part that parses avoids reading
 * "5M views" as a date.
 */
const publishedOf = (v) => {
  const direct = v?.published?.text || v?.published
  if (direct && daysAgo(direct) != null) return String(direct)
  const rows = v?.metadata?.metadata?.metadata_rows || []
  const texts = []
  for (const r of rows) {
    for (const part of r?.metadata_parts || []) {
      const t = part?.text?.text ?? part?.text
      if (t) texts.push(String(t))
    }
  }
  for (let i = texts.length - 1; i >= 0; i--) {
    if (/ago$/i.test(texts[i].trim()) && daysAgo(texts[i]) != null) return texts[i]
  }
  return ''
}

const channelId = (lead) => {
  const u = lead.profile_url || ''
  const m = u.match(/\/channel\/([\w-]+)/)
  return m ? m[1] : lead.channel_id || ''
}

const raw = JSON.parse(readFileSync(inPath, 'utf8'))
const leads = Array.isArray(raw) ? raw : raw.leads || []
console.error(`read ${leads.length} leads from ${inPath}`)

const yt = await Innertube.create({ retrieve_player: false, lang: 'en', location: 'US' })

let done = 0
let failed = 0
const out = []

for (const lead of leads.slice(0, limit)) {
  const id = channelId(lead)
  if (!id) {
    out.push({ ...lead, activity_error: 'no channel id in profile_url' })
    failed++
    continue
  }
  try {
    const ch = await yt.getChannel(id)

    // description + channel age from the About tab
    let desc = ''
    let ageDays = null
    try {
      const about = await ch.getAbout()
      const md = about?.metadata || about || {}
      desc = String(md.description || '')
      const joined = String(md.joined_date?.text || md.joined_date || '')
      const jm = joined.match(/(\d{4})/)
      if (jm) ageDays = Math.round((Date.now() - new Date(`${jm[1]}-01-01`).getTime()) / 86400000)
    } catch { /* About can be missing; history below still decides */ }

    // the Videos tab, one continuation deep: enough to count a year of uploads
    let vids = []
    try {
      let tab = await ch.getVideos()
      vids = tab.videos || []
      for (let i = 0; i < 2 && tab.has_continuation && vids.length < 120; i++) {
        tab = await tab.getContinuation()
        vids = vids.concat(tab.videos || [])
      }
    } catch { /* no public Videos tab */ }

    const ages = vids.map((v) => daysAgo(publishedOf(v))).filter((d) => d != null)
    const newest = ages.length ? Math.min(...ages) : null
    const in12 = ages.filter((d) => d <= 365).length

    // lifetime count: the About tab's own figure when present, else what we paged
    let lifetime = vids.length
    try {
      const about = await ch.getAbout()
      const vc = String(about?.metadata?.video_count || '').replace(/[^\d]/g, '')
      if (vc) lifetime = Math.max(lifetime, Number(vc))
    } catch { /* keep the paged count */ }

    out.push({
      ...lead,
      channel_id: id,
      channel_description: desc,
      uploads_lifetime: lifetime,
      uploads_12mo: in12,
      uploads_dated: ages.length,
      uploads_seen: vids.length,
      days_since_upload: newest,
      channel_age_days: ageDays
    })
    done++
  } catch (e) {
    out.push({ ...lead, activity_error: String(e?.message || e).slice(0, 120) })
    failed++
  }
  if ((done + failed) % 25 === 0) console.error(`  ${done + failed}/${Math.min(leads.length, limit)} enriched`)
  await new Promise((r) => setTimeout(r, 350)) // be a polite client
}

writeFileSync(outPath, JSON.stringify(out, null, 1))
console.error(`enriched ${done}, failed ${failed}, wrote ${outPath}`)
