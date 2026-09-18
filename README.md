# Personal Tracker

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

> **A standalone APK has no bundler, so that trick does not apply.** There is no
> LAN host to borrow, and `localhost` would mean the phone itself. An installed
> build therefore **requires `EXPO_PUBLIC_API_URL`** — point it at the deployed
> site (`https://your-site.netlify.app`) before running `assembleRelease`, and
> make sure `OPENAI_API_KEY` is set in Netlify so the functions can answer.
> Without it every AI call resolves to null and the capture sheet says
> "Voice needs a server". `EXPO_PUBLIC_*` is inlined at build time, so changing
> it means rebuilding the APK.

The proxy is optional. With it stopped the app is fully usable — Smart Tags and
the sleep note render nothing, and the microphone reports that it could not
transcribe rather than losing what you had typed. Speaking an entry falls back
to the typed sheet with the transcript already in it.

Expo Go carries both native modules, so the microphone and the local reminders
work there; only *push* notifications need a development build, and this app
never sends any.

## Speaking an entry

The capture button opens a microphone, not a keyboard. It starts recording on
open — pressing **+** is the consent to speak, and a second tap on a mic would
put a button between you and a sentence you already have ready.

One clip carries the whole day. It is transcribed, split into separate entries,
and each one is filed under its own type and its own day without another tap:

```
spoken   : "Hey, today I ate a grain bowl and iced tea for lunch, and I'm
            feeling pretty exhausted, and I slept about six and a half hours."
filed    : Lunch    grain bowl and iced tea    13:00
           Emotion  TIRED                      today
           Sleep    6.5h                       today
```

Days are read out of the speech, so `yesterday I only slept five hours with
maybe an hour of deep sleep, and I skipped dinner` files the night on yesterday
and the meal on today. Offsets are clamped at today — a spoken note is a report,
never a plan.

The list of what was filed is shown **afterwards**, as a receipt. Nothing is
confirmed first, because the promise is that speaking is enough; a wrong entry
is fixed in the horizon it landed in, the same as a typed one.

Meals with a named sitting get that sitting's clock time rather than the moment
you spoke, so a day dictated at 21:00 still reads breakfast → lunch → dinner in
the meal log. People keep the whole encounter as their note — `met Priya at the
design meetup, she runs the systems team` — since the name is only an index into
it, and the follow-up nudge arms exactly as it does for a typed person.

Everything the model returns is re-derived on the device before it is written:
unknown types, missing sleep hours, a 25-hour night, a `99:99` clock and a
future day are all dropped or clamped there, so a malformed reply costs entries
rather than the journal. A spoken day is one write and one re-render — the batch
commits once, not seven times.

Two ways out. **Type it instead** hands the sheet over at any point before the
clip is sent. And when the words come back but nothing filable is in them —
offline, or a minute of thinking aloud — the transcript opens the typed sheet
already holding it, rather than being thrown away.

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

All of it arrives on **one page**, stacked and scrollable, rather than a run of
sheets to tap through. Four questions fit a page, and paging them one at a time
turned four questions into four dismissals while hiding how much was left.

Each question gets the input its answer needs: two numeric fields for sleep, the
eight-tag grid for a mood, a line of text otherwise — and a microphone in every
case. The four meal questions and the sleep question carry the emotion grid
under their own input, because what you ate and how it sat are one moment, and
separating them gets the second one skipped. Sleep asks it as *And how rested?*
— which is where `TIRED` comes from. Either half alone still saves.

**Done** at the foot files every answer at once. A question left blank is a
skip, and Done records it as one, so it is not re-asked for the rest of the day.
**Not now** at the top walks away without recording anything but the fact that
the app asked. Follow-ups are the exception to both: their three outcomes are
decisions rather than drafts, so they commit where they are tapped and the row
collapses to what was chosen.

The check-in raises itself on every launch, and on returning to the foreground
once per slot per day — a marker written on every exit, including the back
button. A due follow-up overrides even that. `Check in · n` in the dashboard's
top-left is the way back in at any time. Nothing here needs the network.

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

Local notifications only:

- **Daily check-in**, morning and night, repeating. They say nothing about your
  data — they only open the door to the question the app was going to ask.
- **Follow-up**, one-off, per person.
- **Deadline**, on the hour a task or an idea is owed by, and — where one was
  asked for — at the head start before it.

Off by default; the switch is under **Account → Reminders**, along with the two
times and the follow-up delay. Permission is requested at the moment you switch
them on, not at launch. Scheduling is declarative — ours are cancelled and
rewritten on every change, so a changed time cannot leave a stale notification
behind — and `resyncAll` on sign-in re-arms follow-ups and deadlines that a
reinstall or a late-granted permission left with nothing scheduled. Tapping a
notification opens the check-in on the question it was about.

Web has no scheduling; the card says so, and the in-app check-in still works.

## Deadlines

A task or an idea can be owed by a day, and everything that hangs off that:

- an **hour**, or explicitly no hour — "by Friday" and "Friday at four" are
  different promises, and `timed` is what keeps them apart. A deadline with no
  hour lands at the end of the day so that something can be scheduled against
  it, and the app never reads that hour back as one you chose;
- an **early alert**, a chosen number of minutes before the hour. Never
  invented: a nudge at an hour nobody picked trains you to swipe away the ones
  at hours you did;
- a **repeat** — daily, weekdays, weekly, monthly, yearly. Ticking a repeating
  task off does not un-tick it: the one you did stays done and a new one lands
  on the next date, which is what leaves a history of a habit rather than one
  row whose date keeps moving;
- a **priority**, which is the one part that means something undated.

All of it is set through one control, `DueSheet`, wherever a deadline is set:
the sheet an entry is typed into, the sheet it is edited in afterwards, each
task an entry leaves you owing, the assistant's review of a spoken paragraph,
and the question the spoken intake asks. Whichever way an entry reached the
journal, what it is owed by is asked for the same way — and can be changed, or
taken off, at any point afterwards from the row that shows it.

## Where the AI is

Five places. The first three are built so that "say nothing" is a valid outcome;
the last two are where the app admits to waiting.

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

**Day summary** (`POST /api/day-summary`) — the only call that reads a whole day
rather than one capture. Once the day is over, the Timeline sends its entries as
one line each and gets back a heading and a few lines, shown above the list it
summarises. "Over" is a clock question and deliberately not "nothing left to
answer": the always-asked pair closes every check-in whether or not it was
answered, so that queue is never empty and no day would ever qualify. The
boundary is `reminders.evening` — the hour the reader themselves set as the end
of their day — and a day before today is over whatever the hour is now.

The result is stored per day (`State.daySummaries`), so it is bought once rather
than re-billed on every scroll, and it carries a signature of the entries it was
written from: file something at midnight, or correct a note the next morning,
and the summary knows it has been outlived and is written again. A day of fewer
than two entries is left alone — it is already its own summary — and an unsure
model, an unreachable proxy and a build with no server all read the same way:
no card, which is exactly how the day looked before this existed.

**Voice capture** (`POST /api/transcribe`) — the microphone in Universal Capture
and in every check-in question. Recording is `expo-audio` (60s ceiling, counted
down on the button; 120s when the whole day is being spoken at once); the clip
is read to base64 and posted as JSON rather than multipart, which is what lets
the zero-dependency Node proxy and the Netlify function share one payload shape.
Here the transcript is *appended to the draft*, not committed — so the chips,
Smart Tags and editing all behave as if it were typed. This call has a long
timeout, because the user is waiting on it.

**Spoken day** (`POST /api/extract`) — the split behind the capture button. One
transcript in, a list of entries out, each with a type, the speaker's own words
for that one fact, a day offset, and the numbers a type needs (sleep hours,
emotion tags, meal sitting, a clock time only when one was actually said). The
prompt is strict in the same way the classifier is: never merge two facts, never
pad the list, and `{"entries":[]}` is the right answer for a minute of nothing.
The server checks only the type; every other field is re-derived on the device.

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

The splitter, same run:

```
"this morning I had eggs on toast, met Priya at
 the design meetup, she runs the systems team,
 and I need to send the Atlas deck to her
 before Friday"
   → meal / breakfast  "eggs on toast"
     person            "met Priya at the design meetup, she runs the systems team"
     task              "send the Atlas deck to her before Friday"

"yesterday I only slept five hours with maybe one
 hour of deep sleep, and I skipped dinner. Today
 I'm calm but a bit restless"
   → sleep   5.0h / 1.0h deep, dayOffset −1
     meal    "skipped dinner", today
     emotion CALM · RESTLESS, today

"design review at 16:30, and I keep thinking we
 should drop step two of the signup form entirely"
   → meeting "Design review" at 16:30
     idea    "we should drop step two of the signup form entirely"

"um yeah so anyway"                              → no entries
```

The meetup in row one is *not* filed as a meeting: the event where someone was
met belongs to that person's entry, and splitting it into two would put a
phantom appointment in the professional horizon.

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

That prefix, the local-mode flag and the Android notification channel all still
carry the app's old name on purpose. They are addresses, not labels: renaming
the storage key would leave every existing journal on disk with nothing reading
it, and renaming the channel would register a second one beside the first.

> Auth is live; **table sync is not**. Entries still live in AsyncStorage under
> the signed-in account. The schema in `supabase/schema.sql` is ready for it,
> but nothing reads or writes those tables yet.

## Screens

- **Horizon Dashboard** — 50/50 vertical split, sage above, slate below,
  56px capture FAB centred exactly on the dividing line. Tapping the top half
  rises upward into Personal; the bottom half descends into Professional.
- **Speak an entry** — what the FAB opens: recording already running, a countdown
  from 2:00, one Stop-and-save button, and a receipt of what was filed.
- **Check-in** — every question on one scrollable page, 24px serif, hairline-
  ruled between them, a microphone on each, and one Done at the foot. Raised on
  every open; `Check in · n` reopens it.
- **Personal** — the day whole: what the check-in still wants, an 8-tag emotion
  grid that saves on tap, the meal log, the people met and their follow-up
  state, then everything the watch measured — readiness, steps, sleep, heart
  rate, HRV and hydration — as a section rather than a tab of its own.
- **Professional Horizon** — semi-circle productivity gauge, project bars,
  meetings (swipe a row left to mark attended), tasks, and an editable ideas log.
- **Universal Capture** — 60%-height bottom sheet, 32px serif input, context
  tabs, numeric fields when the entry is sleep. Swipe down to dismiss. Reached
  by typing instead of speaking, or by a transcript that could not be split.
- **Sleep Insights** — a stepped chronogram from lights-out to waking, with deep
  runs outlined in sage, plus a 14-night comparison.

## Design notes

- App-owned popups share one bottom-sheet frame: a dimmed context, a small side
  gutter, a rounded raised panel and a centred grip. The entry editor, deadline
  picker, conversations, notifications and timeline responses then supply only
  the controls inside it.
- Charts are hand-drawn SVG at 1px stroke — no fills, no gradients, no chart
  library.
- Larken and Switzer are licensed faces and are not bundled. **Fraunces** and
  **Inter** stand in at matching optical weights; JetBrains Mono is the real
  thing. Swap the five entries in `useFonts` in `mobile/App.tsx` if you license
  the originals.
- The bottom bar holds three tabs — Timeline, Personal, Professional — and a
  fourth seat that is not a tab. Health used to sit there; it was never a
  fourth part of a life, so it reads as a section inside Personal now, on the
  same page as the mood and the meals it is about. The seat it vacated carries
  the two things you open the app to do, which used to sit at opposite corners
  of the screen: a bell in the top right for what is waiting, and a microphone
  floating over the bottom right for saying something. One filled circle with
  the waiting count on it, and a gesture each: press it to answer what the
  badge is telling you, hold it for the capture dial — the day's questions on
  the rings, every kind of entry around them. They were briefly one sheet with
  both halves stacked, which made the commonest thing anybody does here cost a
  press and then a second press past a list nobody asked to read.
- The navigation and that seat float over the page and get out of the way
  of a deliberate downward read. They come back four ways: reverse direction,
  reach the top, reach the bottom, or simply stop for two seconds. The last two
  matter most — a page at its end has nothing left to read, and reaching for
  the microphone is the commonest reason to stop scrolling in the first place.
- A timeline row's marker is a checkbox on the three kinds that owe something —
  a task to be done, a meeting to be turned up to, a person to be rung — and
  the plain dot on the four that only record what happened. Ticking it strikes
  the words through and ticking it again puts them back; the entry sheet is for
  correcting a record, not for finishing one. The box wears the row's own
  accent, so an overdue task stays red.
- Every entry says who put it there. A hand (`✍`) is a sentence somebody
  typed — at the composer, the capture sheet, the check-in or a dashboard. A
  microphone (`🎙`) is a sentence spoken and sorted into a kind by the
  extractor: the words are a transcript and the kind is a guess. A cog (`⚙`)
  is a line an automation filed on its own. The glyph sits at the head of a
  timeline row and the sheet that opens on that row spells it out, because
  rewriting your own sentence, correcting a machine that misheard you, and
  turning off a rule that will file the same line again tomorrow are three
  different acts behind one text box. A night and a day's moods carry no mark:
  neither is a sentence anybody wrote. Entries filed before this existed have
  no mark stored and read as written by hand.
- State persists to AsyncStorage, namespaced per account. A cold install starts
  empty and stays empty: every number on every screen came from something you
  actually recorded or something the watch actually measured. Where there is no
  reading, quantities show a greyed `0` and rates show `—`.
- Signed in, the journal is also mirrored to Supabase — see
  [Cloud sync](#cloud-sync).

## Cloud sync

The device is the source of truth; Supabase is its mirror.

Every write lands in AsyncStorage first and the whole journal is pushed up two
seconds after the writing stops, so the app is fully usable with no signal and a
failed backup costs nothing. `mobile/src/cloud.ts` holds all of it.

**A pull only ever happens into an empty journal** — a fresh install, a new
phone, a reinstall. This is the part worth understanding, because it is a
deliberate limit rather than an oversight:

- Real merge needs a per-field clock on every record and a rule for every kind
  of collision. Without one, a two-way sync that guessed would eventually
  resurrect a task you ticked off or drop a meal.
- So the failure mode is *"this phone is behind"*, which you can see, instead of
  *"something rewrote my journal"*, which you cannot.
- The cost, stated plainly: **two phones both holding entries will not
  converge.** The last one to push is the copy the cloud keeps.

A pull that *fails* is held distinct from one that finds nothing. An empty
journal is pushed up as a set of deletes, so if a failed read were reported as
an empty account, one launch in a tunnel would clear the cloud copy. When the
download fails, the session simply never pushes.

Not mirrored: `answered`, the seven-day record of which check-in prompts this
device has already raised. That is UI state, and syncing it would let one
phone's skip silence the question on another.

Account → **Storage** shows the last backup and offers a manual one.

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
| `GOOGLE_MAPS_API_KEY` | Geocoding API key (optional — without it place search falls back to the phone's own geocoder, and the web build cannot search at all) |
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
