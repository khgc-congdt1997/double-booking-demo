# Recording script: Cove, Product & Support Engineer

Target length: about 7 minutes. Speak at a calm pace, about 140 words a minute.
Words in **[brackets]** are yours to fill in. Lines starting with ▶ are what to do on screen.

| Part | What | Time |
|---|---|---|
| Intro | Who you are | 0:15 |
| 1 | Partner update: email-sync failure | 1:00 |
| 2 | Double-booking race, live | 3:00 |
| 3 | A real AI debugging interaction | 1:45 |
| 4 | 25-hour week, start date, budget | 1:00 |

## Before you record

```bash
cd D:\dev\double-booking-demo
npm run db:up        # Postgres on port 5433
npm run db:init      # empty tables
npm test             # check everything is green once, off camera
```

Open in the editor, one tab each: `src/bookings.js`, `test/bookings.test.js`.
Open a terminal with a large font. Close Slack, email, anything with client names.

---

## Intro (15 seconds)

> Hi, I'm **[your name]**. I'll do the four parts in order: a partner update, the
> double-booking race recreated live, an AI debugging session, and my weekly plan.
> Everything here is a sanitized demo project, with no client code or data.

---

## Part 1: partner update (60 seconds, about 150 words)

Read it as if you're speaking to the partner on a call. No screen needed, or show
the text on screen.

> Hi Sarah, a quick update on the email sync issue.
>
> **What we know:** since about 10:40 this morning, Toronto time, new emails from
> applicants are not appearing in Cove for your team. Emails sent from Cove are
> still going out. We've confirmed it on three of your user accounts. Other
> partners are syncing normally, so it looks specific to your connection. No
> applicant data has been lost: the emails are still in your mailbox, and Cove
> will pull them in once sync resumes.
>
> **What we don't know yet:** the cause.
>
> **What I'm checking next:** first, whether your mailbox connection needs to be
> re-authorized, because that's the most common cause. Then the sync logs for the
> first failed attempt, and whether this morning's release changed anything on our side.
>
> **In the meantime:** please check applicant emails directly in your inbox.
>
> I'll send the next update by **1:00 PM Toronto time** today, even if we don't
> have a fix yet.

Why it works, if they ask: facts, unknowns and planned checks are separate, the
partner has a workaround, and the next update time is a promise you can keep
whatever the checks find.

---

## Part 2: the double-booking race (3 minutes)

### 2a. The bug (45 seconds)

▶ Show `src/bookings.js`, function `checkThenInsert`.

> This is a simplified recreation of the bug. To book a truck, the code checks
> whether the slot is free, then inserts. Two requests that arrive together can
> both pass the check before either one has inserted. So both succeed.
>
> In production the gap was a few milliseconds. In this demo I've widened it to
> 200 milliseconds, so the race happens every time and I can show it reliably.

▶ Run:

```bash
npm run race -- naive
```

> Two identical requests at the same moment. Both got HTTP 201, and the table
> has two bookings for Truck 1 from 9 to 11. That's the double booking.

### 2b. The tempting fix that doesn't work (30 seconds)

▶ Show `bookInTransaction`. Run:

```bash
npm run race -- transaction
```

> The first thing people try is wrapping it in a transaction. It's still
> double-booked. Postgres runs at READ COMMITTED by default, and neither
> transaction can see the other's insert until it commits. So both checks still
> find nothing. A transaction makes the writes atomic; it doesn't stop two
> transactions reading the same thing at the same time.

### 2c. The fix (60 seconds)

▶ Show `bookLocked` and `withTransaction`.

> The fix is to make the second request wait. Inside the transaction, I lock the
> truck's row with `SELECT ... FOR UPDATE` **before** checking for clashes.
>
> The transaction boundary is: BEGIN, lock the truck, check, insert, COMMIT.
> The lock is held until COMMIT. The second request stops at the lock. When the
> first commits, the second continues, runs its check against committed data,
> finds the booking, and is refused.
>
> The lock is per truck, so bookings for other trucks don't wait.
> I keep the transaction short: confirmation emails and partner calls happen
> **after** commit, never while holding the lock. And there's a 5-second lock
> timeout, so nothing waits forever.

▶ Run:

```bash
npm run race -- locked
npm run race -- locked 20
```

> One request gets 201, the other gets 409. With twenty at once: one booking,
> nineteen refusals.

### 2d. What the losing request gets (15 seconds)

▶ Show the top comment of `src/app.js`.

> The loser gets HTTP 409 Conflict with the code SLOT_TAKEN and a plain message
> to pick another slot. It's a clear answer the UI can show, not a 500. If a
> request ever waits past the lock timeout, it gets a 503 with Retry-After,
> because nothing was written and retrying is safe.

### 2e. Tests (30 seconds)

▶ Run:

```bash
npm test
```

> The first two tests reproduce the bug, so it can't quietly come back. Then the
> fix: exactly one of two succeeds, exactly one of twenty, back-to-back slots
> are both allowed, and holding one truck's lock doesn't block another truck.
>
> The last test is a second safety layer: a Postgres exclusion constraint that
> refuses overlapping time ranges for the same truck. Even the buggy code can't
> double-book once it's there. The lock gives the clean 409; the constraint
> guarantees integrity even if a future code path forgets the lock.

---

## Part 3: a real AI debugging interaction (1 minute 45 seconds)

**This must be a real session, recorded as it happens.** Don't read out an
answer written in advance: they're judging how you review what the AI gives you.

### Before recording

▶ In a scratch copy, reset `src/bookings.js` to the naive version only:

```bash
git stash -u   # if needed
git checkout -b ai-session
```

### The prompt to use (paste it into Claude or ChatGPT on screen)

> I have a Node.js + Express + Postgres booking API. Under load, the same truck
> sometimes gets booked twice for the same time slot. Here is the booking code
> and the table schema (sanitized). Find the cause, propose a fix, and tell me how
> to prove it with a test. Explain any trade-offs.
>
> [paste `checkThenInsert` + `bookNaive` from src/bookings.js and db/schema.sql]

### What to say while it answers (fill in from what the AI actually says)

> It identified the check-then-insert race. Its proposed change is **[what it
> proposed]**.

### Your review: pick the point that is true for the answer you got

Check its answer against this list. You only need **one** genuine point you
changed or rejected.

| If the AI… | What you say and do |
|---|---|
| Just wraps the code in a transaction | "That doesn't fix it at READ COMMITTED." ▶ Run `npm run race -- transaction`: still two bookings. Rejected. |
| Uses `SERIALIZABLE` | "That works, but the loser gets a serialization error, 40001, which needs a retry loop the answer didn't include. Without it, users see 500s." Rejected, or changed to add the retry. |
| Uses an in-memory mutex or lock in Node | "That only works with a single server process. With two instances behind a load balancer it double-books again." Rejected. |
| Uses `pg_advisory_lock` (session-level) | "With a connection pool, a session lock can outlive the request if it isn't released. I changed it to `pg_advisory_xact_lock`, or a row lock, which releases at COMMIT." Changed. |
| Sends the confirmation email inside the transaction | "That holds the lock during a network call. I moved the email to after COMMIT." Changed. |
| Returns 500, or a generic error, to the loser | "The loser should get a 409 the UI can explain." Changed. |
| Proposes only a unique index on (truck, start time) | "That misses overlaps that don't start at the same minute, like 9–11 and 10–12. I used a range exclusion constraint instead." Changed. |
| Gets it right first time (row lock or exclusion constraint) | Accept it, but say what you checked: "I don't trust it until a test fails before and passes after." Then point out what it missed: lock timeout, 409 mapping, or emails after commit. |

▶ Then apply the change, run `npm run race -- naive` before and the fixed mode
after, and run `npm test`.

> I use AI to get to a hypothesis and a first draft faster. I don't merge
> anything until a test reproduces the failure and the same test passes after the change.

---

## Part 4: the 25-hour week (1 minute)

> I work Monday to Friday, **9 AM to 2 PM Toronto time**, five hours a day, 25
> hours a week. A typical week:
>
> - **About 9 hours: tickets and investigation.** I start each day at 9 with
>   the ticket queue and partner inbox, so partners hear from us early in their day.
>   Urgent issues go first; everything gets a first reply the same day.
> - **About 8 hours: shipping and verifying fixes.** I reproduce, fix, test and
>   check in production that the fix worked. When a fix needs another engineer,
>   I hand over a reproduction, the evidence and a proposed fix, then verify it
>   when it ships.
> - **About 4 hours: partner calls and training.** Booked in the late morning,
>   Toronto time.
> - **About 4 hours: product coordination.** Turning feedback into clear
>   engineering tickets, FAQs and how-to guides, and the weekly release report,
>   which I send on Fridays.
>
> I can start on **[earliest start date]**.
>
> And to confirm: CAD 1,000 a month is the total, including any client-side
> platform fees. It covers the full 25 hours every week, about 108 hours a month,
> with no 100-hour cap.

---

## After recording

- Watch it once for anything sensitive on screen: tabs, notifications, file paths with client names.
- Check the length is 5–8 minutes.
