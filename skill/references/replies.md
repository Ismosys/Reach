# Replies, objections, follow-ups and closing

The hard part of cold outreach is not finding leads or writing pitches. It is here. Warm
replies are rare and expensive, only a fraction of them ask what it costs, and that is
where the funnel fails: at the price conversation, not at the reply.

So this is the part to be most careful about, and the part where most of the value is.

## Before anything: read the thread

```bash
node scripts/read-mail.mjs thread --to them@example.com
```

That returns every message exchanged with this prospect across every configured account
and every mailbox, in chronological order, with the direction of each, plus which account
holds the thread.

**Reply from the account that holds the thread, signed with that account's name.**
Replying from a different inbox breaks the thread and reads as a different person.

To see everything waiting:

```bash
node scripts/read-mail.mjs replies --days 30
```

That lists inbound mail from addresses this install has written to, classified as
`price_ask`, `wants_a_call`, `positive`, `objection`, `question`, `opt_out` or
`auto_or_bounce`. The classification is a first read, never the last word: read the body.

## An opt-out is handled first and immediately

If anybody asks not to be written to again, in any wording:

```bash
node scripts/records.mjs suppress them@example.com --note "asked to stop"
```

Do that before anything else in the session, tell the user it is done, and never write to
that address again from any inbox or campaign. It is both the law and the only decent
response. Do not send a confirmation email unless they asked a question too.

## Order of work on any reply

1. **Research them again before writing a word**, even when they only asked the price.
   What has changed since the first email is often the hook for the close.
2. **Answer what they actually asked, first and plainly.** Not after two paragraphs of
   context. If they asked the price, the number is in the first few lines.
3. **Then one or two specific observations that justify it.**
4. **Close with a question answerable in one word.**

A reply is solicited mail, so the cold-email footer and the no-price rule do not apply to
it. The closing question still does.

## They asked the price

This is the moment the whole funnel exists for, and the moment it has historically died.

- **Give the number plainly.** Hedging reads as shame about it.
- **Then make it concrete.** For a business, the payback: at their own published rate, the
  work pays for itself in N hours or N sessions. That arithmetic is unanswerable in a way
  no benefit statement is. For an individual, what they get and when.
- **Attach a real date.** "We start Monday, you are live by the 18th." A price with no
  date is a quote; a price with a date is a decision.
- **Then the one-word question.** "Shall I send the deposit link?"
- **Keep the number consistent.** Changing it per reply teaches people to wait for a
  better one.
- **Never volunteer a discount nobody asked for.** If you must discount, trade it: a
  testimonial, a case study, referrals. If you need a sweetener, add something that costs
  you little and is worth something to them, rather than cutting the headline price.

## Objections, and what actually works

**"It is not a priority right now."** Agree with them, honestly and first. Then make the
timing case **once**, calmly, sandwiched between two sentences that hand the decision
back. Close with something that needs no decision at all, like an offer to send the plan
for whenever they are ready. Never fake scarcity or a deadline: it is the fastest way to
become the kind of email they delete.

**"How do I know I will own it / can I leave?"** Answer every part generously and
unambiguously, then say why you are firm about it. The strongest version ties back to the
pitch: *"the whole reason I wrote to you is that your audience sits on a platform you do
not control. It would be hypocritical to build you something you do not control either."*

**"Too expensive."** Not the same objection as "I have no money". Ask which it is, by
offering the smaller option. If they have no budget at all, say so kindly and leave the
door open; do not discount your way into a bad project.

**"We already have someone."** Do not attack the incumbent. Ask what they wish were
different, and offer the one free fix. Most of these are not won now; they are won when
the incumbent next disappoints them, and the only way to be there is to have been useful
once.

**"Send me more information."** Usually a polite no, sometimes real. Answer with the
narrowest possible next step, not a brochure: one page, specific to them, and a question.

**Silence after a positive reply.** One follow-up, with something new in it, and then
leave it. Chasing a warm lead into silence converts it into a hard no.

## Follow-ups

Default intervals: around 4 days, then 11, then stop. Maximum two, unless the user's
rules say otherwise.

**A follow-up must carry something new**: another verified finding, a genuinely useful
piece of free value, or a relevant thing that has changed. "Just bumping this to the top
of your inbox" is a reason to be filtered.

Follow up in the same thread, from the same inbox, with the same signature. A follow-up
from a new address is a new cold email and is treated as one.

## Every warm reply ends in a closing question

The most common failure in this entire system was a beautifully written reply that never
asked for anything. Every warm thread needs:

1. A real date
2. The number and the deposit
3. A question answerable in one word

If the user's warm replies have been sitting unanswered, say so before starting any new
batch of cold email. Twenty-seven answered warm replies that never asked for the sale is
a worse problem than not having enough leads, and it is the cheaper one to fix.

## Auto-replies and bounces

`auto_or_bounce` messages are not replies. A hard bounce means the address is wrong:
suppress it so it is never retried. An out-of-office is not an objection and not an
invitation; note the return date and leave the thread alone until then.
