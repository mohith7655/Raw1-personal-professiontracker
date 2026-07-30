# Dual Horizon

A journaling utility that keeps personal well-being and professional output on
two separate horizons — so work stress never bleeds into wellness data.

React Native (Expo SDK 57) + a small zero-dependency Node proxy that holds the
OpenAI key server-side.

```
mobile/    Expo app (TypeScript)
server/    AI proxy — static-free, no npm dependencies
```

## Running it

Two terminals.

**1. AI proxy**

```bash
cd server
node server.js          # http://localhost:5173
```

**2. App**

```bash
cd mobile
npm start               # then press i / a, or scan with Expo Go
```

The app finds the proxy automatically: it reuses the LAN host the Metro bundler
is already serving on and swaps in port `5173`, so a physical device hits the
same machine. Override with `EXPO_PUBLIC_API_URL` if the proxy lives elsewhere.

The proxy is optional. With it stopped the app is fully usable — Smart Tags and
the sleep note render nothing, and the microphone reports that it could not
transcribe rather than losing what you had typed.

Expo Go carries both native modules, so the microphone and the local reminders
work there; only *push* notifications need a development build, and this app
never sends any.

## The check-in

The app asks rather than waits. A check-in is two questions asked **every single
time**, plus at most **two** more chosen by the hour and by what today's journal
is still missing.

**Every open, answered or not:**

| Always asks | Files |
| --- | --- |
| Did you meet someone? | a person, and arms the follow-up nudge |
| Any idea worth keeping? | an idea |

These two repeat because they are the records that are lost if they are not
caught the day they happen — a name nobody wrote down is gone by evening — and
because a second one is a second record rather than a correction. Everything
below is asked once, and stops once it has an answer.

**Then, by the clock — at most two, and only what today is still missing:**

| Opened | Asks |
| --- | --- |
| 04:00–10:59 | How did you sleep? · Breakfast? · What has to happen today? |
| 11:00–15:59 | Lunch? · How is the day sitting? |
| 16:00–18:59 | Anything to snack on? · How is the day sitting? |
| 19:00–21:59 | Dinner? · How did today land? |
| 22:00–03:59 | Dinner? · How did today land? · Anything to carry into tomorrow? |

Each question gets the input its answer needs: two numeric fields for sleep, the
eight-tag grid for a mood, a line of text otherwise — and a microphone in every
case. The four meal questions and the sleep question carry the emotion grid
under their own input, because what you ate and how it sat are one moment, and
splitting them into two screens gets the second one skipped. Sleep asks it as
*And how rested?* — which is where `TIRED` comes from. Either half alone still
saves.

**Skip** carries the same weight as **Save** and is remembered for the rest of
the day. The check-in raises itself on every launch, and on returning to the
foreground once per slot per day — a marker written on every exit, including the
back button. A due follow-up overrides even that. `Check in · n` in the
dashboard's top-left is the way back in at any time. Nothing here needs the
network.

## People, and being reminded of them

`met Priya at the design meetup` files a **person** — the one record in the
journal that expects to be revisited, because a name you do not act on is a name
you lose. The name is parsed out of the text (the verb phrase is stripped, then
the leading run of capitalised words taken), and the note is kept whole, since
getting the label slightly wrong costs a label and not a record.

Three days later — configurable, and at 10:00 rather than the same clock minute —
the check-in asks whether you followed up: **Yes, followed up** closes it,
**Remind me later** pushes it out two days, **Let it go** closes it unanswered.
People appear in the Personal Horizon, in a day's detail, on the timeline, and
as a *People met* row in the month summary.

## Reminders

Local notifications only, and deliberately just two kinds:

- **Daily check-in**, morning and night, repeating. They say nothing about your
  data — they only open the door to the question the app was going to ask.
- **Follow-up**, one-off, per person.

Off by default; the switch is under **Account → Reminders**, along with the two
times and the follow-up delay. Permission is requested at the moment you switch
them on, not at launch. Scheduling is declarative — ours are cancelled and
rewritten on every change, so a changed time cannot leave a stale notification
behind — and `resyncAll` on sign-in re-arms follow-ups that a reinstall or a
late-granted permission left with nothing scheduled. Tapping a notification
opens the check-in on the question it was about.

Web has no scheduling; the card says so, and the in-app check-in still works.

## Where the AI is

Three places. The first two are built so that "say nothing" is a valid outcome;
the third is the one place the app admits to waiting.

**Smart Tags** (`POST /api/classify`) — while you type in Universal Capture, the
text is classified into a domain and entry type. The model is prompted to score
its own confidence strictly, and the client discards anything under 0.7. What
you see depends on what you have already done:

| Situation | UI |
| --- | --- |
| You have not picked a type | The suggested chip is selected, marked with a small dot |
| You picked a type, model agrees | Nothing |
| You picked a type, model disagrees | A single "Reads more like →" chip you can accept or ignore |
| Model is unsure, offline, or slow | Nothing |

**Sleep pattern note** (`POST /api/sleep-insight`) — Sleep Insights sends the
last 14 nights and asks for one observation *only if* the data holds something
non-obvious: a real trend, a drift in deep sleep, unusual variance. Flat or
healthy data returns `show: false` and the screen stays clean. There is no
spinner and no placeholder card, because most days there is nothing to say.

**Voice capture** (`POST /api/transcribe`) — the microphone in Universal Capture
and in every check-in question. Recording is `expo-audio` (60s ceiling, counted
down on the button); the clip is read to base64 and posted as JSON rather than
multipart, which is what lets the zero-dependency Node proxy and the Netlify
function share one payload shape. The transcript is *appended to the draft*, not
committed — so the chips, Smart Tags and editing all behave as if it were typed.
This is the one call with a long timeout, because the user is waiting on it.

Verified against the live API:

```
"ate a grain bowl and iced tea for lunch"    → meal / personal      (0.90, shown)
"redesign the onboarding flow"               → idea / professional  (0.90, shown)
"met Priya at the design meetup, she runs
 the systems team"                           → person / personal    (0.90, shown)
"send the Atlas deck to Priya before Friday" → task / professional  (0.90, shown)
"hmm not sure about that thing"              → 0.40, suppressed
14 flat nights at 7.4h                       → show: false
deep sleep 2.4h → 0.8h over 10 nights        → "Deep sleep has decreased from 2.4h to 0.8h over ten nights."
```

A person named inside a work action stays a task — that disambiguation is in the
prompt, and the two rows above are the check that it holds.

Voice, end to end (spoken clip → proxy → classifier):

```
spoken   : "Met Priya at the design meetup, she runs the systems team at Kite."
proxy    : "Met Priya at the design meetup. She runs the systems team at Kite."
classify : person / personal (0.90)
name     : "Priya"
```

## Accounts

Supabase Auth, with three ways in:

- **Email + password** — `signInWithPassword` / `signUp`. If email confirmation
  is on, sign-up returns no session and the screen says so.
- **Guest** — `signInAnonymously`. Needs **Authentication → Providers →
  Anonymous sign-ins** enabled; the error message says as much if it isn't.
- **This device** — skips accounts entirely. Also the only option shown when no
  Supabase project is configured, so the app never dead-ends on missing env vars.

Journals are namespaced per account (`dual-horizon:v1:<user-id>`), so signing in
as someone else swaps the whole data set. Sign-out is under the initial in the
dashboard's top-right corner.

> Auth is live; **table sync is not**. Entries still live in AsyncStorage under
> the signed-in account. The schema in `supabase/schema.sql` is ready for it,
> but nothing reads or writes those tables yet.

## Screens

- **Horizon Dashboard** — 50/50 vertical split, sage above, slate below,
  56px capture FAB centred exactly on the dividing line. Tapping the top half
  rises upward into Personal; the bottom half descends into Professional.
- **Check-in** — one question per screen in 32px serif, progress squares, and a
  microphone on each. Raised on every open; `Check in · n` reopens it.
- **Personal Horizon** — sleep bars, an 8-tag emotion grid that saves on tap,
  a people list with its follow-up state, meal log.
- **Professional Horizon** — semi-circle productivity gauge, project bars,
  meetings (swipe a row left to mark attended), tasks, and an editable ideas log.
- **Universal Capture** — 60%-height bottom sheet, 32px serif input, context
  tabs, numeric fields when the entry is sleep. Swipe down to dismiss.
- **Sleep Insights** — a stepped chronogram from lights-out to waking, with deep
  runs outlined in sage, plus a 14-night comparison.

## Design notes

- Sharp corners everywhere (4px only on buttons), 1px borders, and no drop
  shadows at all.
- Charts are hand-drawn SVG at 1px stroke — no fills, no gradients, no chart
  library.
- Larken and Switzer are licensed faces and are not bundled. **Fraunces** and
  **Inter** stand in at matching optical weights; JetBrains Mono is the real
  thing. Swap the five entries in `useFonts` in `mobile/App.tsx` if you license
  the originals.
- State persists to AsyncStorage. A cold install seeds two weeks of plausible
  sleep so the charts are legible on first launch, plus two people — one
  follow-up already due, one closed — so the People section and the nudge queue
  read as designed. Clear app data to see the empty states.

## Deploying

### 1. Supabase

Dashboard → **SQL Editor** → New query → paste [`supabase/schema.sql`](supabase/schema.sql) → Run.
It is idempotent, so re-running after edits is safe.

Then **Authentication → Providers → Anonymous sign-ins → Enable** (or wire a
real provider). Every table is keyed to `auth.uid()` with row-level security
forced on, so with no session attached the API returns zero rows by design.

Keys, from **Project Settings → API Keys**:

| Key | Where it goes | Why |
| --- | --- | --- |
| `sb_publishable_…` | `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Safe to ship; RLS constrains it |
| `sb_secret_…` | Netlify env var only, never `EXPO_PUBLIC_*` | **Bypasses RLS** — full read/write over every user's data |

### 2. Netlify

Connect the GitHub repo. [`netlify.toml`](netlify.toml) already sets build
command, publish directory and function routing, so leave the UI build fields
empty and let the file win.

Then **Site configuration → Environment variables**:

| Variable | Value |
| --- | --- |
| `OPENAI_API_KEY` | your OpenAI key |
| `OPENAI_MODEL` | `gpt-4o-mini` (optional) |
| `OPENAI_TRANSCRIBE_MODEL` | `gpt-4o-mini-transcribe` (optional) |
| `EXPO_PUBLIC_SUPABASE_URL` | `https://YOUR-PROJECT-REF.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` — only if a function needs to bypass RLS |

`EXPO_PUBLIC_*` variables are **inlined into the shipped JavaScript** at build
time. Anything secret must not carry that prefix.

Every push to `main` triggers a deploy.

### 3. Local parity

`netlify dev` from the repo root serves the web build and the functions
together on one origin, which is what production looks like. For native
development, `node server/server.js` plays the same role over the LAN.

## Security

`server/.env` holds the OpenAI key and is gitignored. The key never reaches the
device — the app only ever talks to the proxy.

The key currently in that file was shared in plaintext, so treat it as
compromised and rotate it at
<https://platform.openai.com/api-keys> before this goes anywhere real.
