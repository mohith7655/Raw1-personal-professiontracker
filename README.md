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

In a browser instead: `npm run web` from `mobile/`. A start takes about ten
seconds, most of it Metro setting up its file watcher over `node_modules` —
Windows has no Watchman, so it watches every folder. `metro.config.js` keeps
the native folders (each package's `android/` and `ios/`, the Gradle output an
APK build leaves in them) out of that walk, which halves it. Avoid
`npm run web:clear` unless something is actually stale: it throws the caches
away and the next start pays for all of it again.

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

The proxy is optional. With it stopped the app is fully usable — the sleep note
renders nothing, and the microphone reports that it could not
transcribe rather than losing what you had typed. Speaking an entry falls back
to the typed sheet with the transcript already in it.

Expo Go carries both native modules, so the microphone and the local reminders
work there; only *push* notifications need a development build, and this app
never sends any.

## Speaking an entry

The capture sheet opens ready for typing or speech. Tap its microphone to start
recording, then tap Stop to transcribe and file the words.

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

Only **one question is on screen at a time**. A compact, reminder-style answer
row keeps the text field between a status circle and a blue check. The check
advances to the next question while keeping earlier answers as drafts; Previous
returns to them. The queue count shows how much is left.

Each question gets the input its answer needs: two numeric fields for sleep, an
eight-tag grid for mood, or a simple text field with a microphone. Mood and
energy follow-ups are asked as separate steps after the main answer, rather
than appearing together beneath it. Sleep asks its extra step as *And how
rested?* — which is where `TIRED` comes from.

A question answered after its minute has passed asks **When was this?**, already
set to the minute it was asked for, so breakfast answered at three still files at
breakfast. One from an earlier day offers the days since as well, set to its own
day, and the header says *Filling in* that day. Either can be changed; the
question is marked answered on the day it belonged to. Tapping a question in the
timeline's *Still unanswered* list opens the check-in on that question; answering
it out loud from the microphone beside it asks the same *When was this?*, and a
spoken answer files there even when the words named another hour. A question on
a routine block is asked from the minute its block starts (plus any lag), never
before.

**Done** files drafted answers at any point. Blank questions remain unanswered;
**Skip** refuses the current question for the rest of the day. **Not now** at
the top walks away without recording an answer. Follow-ups are the exception:
their three outcomes are decisions rather than drafts, so they commit where
they are tapped and the row collapses to what was chosen.

The check-in raises itself on every launch, and on returning to the foreground
once per slot per day — a marker written on every exit, including the back
button. A due follow-up overrides even that. `Check in · n` in the dashboard's
top-left is the way back in at any time. Nothing here needs the network.

Every card on **Questions** carries an eye that opens this same page asking just
that question, headed *Preview · nothing is kept*. It answers like the real one
— what opens on a Yes, the scales, the steps — but files nothing, moves no mood
or energy on the day, and offers neither the day arrows, *Stop asking*, nor
saving a place. *Close* leaves it; the day's own check-in is untouched.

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

With **Account → Offer to record new places** enabled, a stop at an unknown location
lasting ten minutes offers **Add this location to your journal?**. Android may
delay delivery while the app is in the background. Tapping the notice or
**Add to journal** opens one question at a time: the place's name, what it is
about, whether the visit is personal or professional (or both), what you are
doing, and who you met. Names lead to a final question about the conversation
or a next step; **Nobody** saves a quiet visit without creating a person.
Back keeps earlier answers editable. Nothing is saved until the final tick,
and cancelling discards the draft. The saved stop and its answers appear in
the Timeline's travel card. Each named person is also saved in People, linked
to the location and the original local arrival time, with the usual follow-up
reminder. The notification retains the stop's coordinates even when opened
after travelling somewhere else.
An unwatched stop is labelled with when it was recorded; it does not claim
you are still there or block a later geofence visit from starting.

**Record location history**, in Account or the Timeline travel card, records
timestamped GPS fixes even at saved places. It is a separate, per-device opt-in
from new-place questions, requires background location access, and uses an
Android foreground notification. History stays on this device for 31 days,
scoped to the active account; signing out stops recording for that account.
Full history uses GPS precision and keeps up to one fix per minute; place-only
reminders use lower-power sampling.

The Timeline's **Time by place** shows a day or week breakdown with home/away
percentages and time at gym, work, outdoors and other kinds. Set saved places'
kinds in **Places**, including Home to distinguish home from away. Percentages
use recorded time: only consecutive good fixes up to five minutes apart count.
Gaps are shown as unrecorded, and OS delivery can delay updates. The optional
route previews recorded positions. **Location goals** set a daily minimum or
limit in hours for home, away, gym, another kind, or a specific saved place.
Tap a goal to edit or delete it; Week compares recorded time with the daily
target multiplied by days so far that week. These goals are independent of
per-visit stay timers. Goals sync with the journal; raw GPS history does not.

## Reminders

Local notifications only:

- **Daily check-in**, morning and night, repeating. They say nothing about your
  data — they only open the door to the question the app was going to ask.
- **Follow-up**, one-off, per person.
- **Deadline**, on the hour a task or an idea is owed by, and — where one was
  asked for — at the head start before it.

The daily check-in and follow-up notifications are off by default; their switch
is under **Account → Reminders**, along with the two times and the follow-up
delay. Deadlines and questions you set yourself have their own schedules.
**Disable All Notifications** in Questions pauses every schedule on this device
until **Resync Notifications** or the daily check-in switch turns them back on.
Permission is requested from the reminder controls, not at launch. Scheduling
is declarative — ours are cancelled and rewritten on every change, so a changed time cannot leave a stale notification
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

Four places. The first two are built so that "say nothing" is a valid outcome;
the last two are where the app admits to waiting.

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

**Voice capture** (`POST /api/transcribe`) — the microphone in the typed composer
and in every check-in question. Recording is `expo-audio` (60s ceiling, counted
down on the button; 120s when the whole day is being spoken at once); the clip
is read to base64 and posted as JSON rather than multipart, which is what lets
the zero-dependency Node proxy and the Netlify function share one payload shape.
Here the transcript is *appended to the draft*, not committed — so editing it
behaves as if it were typed. This call has a long
timeout, because the user is waiting on it.
For a meeting captured with the dedicated voice sheet, up to 4,000 characters
of the transcript are kept even when the entry extractor returns only an
excerpt. A longer meeting can also be reviewed as a summary before filing.
The proxy uses `gpt-transcribe` by default.

**Spoken day** (`POST /api/extract`) — the split behind the capture button. One
transcript in, a list of entries out, each with a type, the speaker's own words
for that one fact, a day offset, and the numbers a type needs (sleep hours,
emotion tags, meal sitting, a clock time only when one was actually said). The
prompt is strict: never merge two facts, never pad the list, and `{"entries":[]}` is the right answer for a minute of nothing.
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

Voice, end to end (spoken clip → proxy → splitter):

```
spoken   : "Met Priya at the design meetup, she runs the systems team at Kite."
proxy    : "Met Priya at the design meetup. She runs the systems team at Kite."
extract  : person  "met Priya at the design meetup, she runs the systems team at Kite"
name     : "Priya"
```

## Accounts

Supabase Auth, with three ways in:

- **Email + password** — `signInWithPassword` / `signUp`. If email confirmation
  is on, sign-up returns no session and the screen says so. **Forgot password?**
  on the gate emails a reset link (`resetPasswordForEmail`); the link signs the
  web build in, and the new password is set from Account → **Change password**
  (`updatePassword`). Both ride the project's email settings — if confirmation
  mail is not arriving, nor will the reset link.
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
- **Check-in** — one question at a time, a compact answer row with a microphone
  and check to advance, and drafts retained while moving through the queue.
  The sleep question takes its hours and deep hours typed into two boxes or
  said in the answer row under them ("seven and a half hours, two deep" fills
  whichever box is empty), and keeps the words on the night.
  Raised on every open; `Check in · n` reopens it.
- **Travel** — on the Timeline: the day's stops and trips, from the fences
  round saved places and from a Google Timeline export. Google has no live
  Timeline feed, so the export is the way in: on Android, Settings → Location →
  Location services → Timeline → Export Timeline data, then **Import a Google
  Timeline export** on the card. Under the day, **This week**: every place visited Monday to Sunday,
  gym and beach alike — its icon, a dot for each day, how many times and how
  long. The sample journal fills two weeks of it.
- **Personal** — the day whole: what the check-in still wants, an 8-tag emotion
  grid that saves on tap, the meal log, the people met and their follow-up
  state, then everything the watch measured — readiness, steps, sleep, heart
  rate, HRV and hydration — as a section rather than a tab of its own.
- **Professional Horizon** — semi-circle productivity gauge, project bars,
  meetings (swipe a row left to mark attended), tasks, and an editable ideas log.
- **Sleep and mood sheet** — 60%-height bottom sheet for the two kinds that are
  not a sentence: hours for a night, a word for a mood. Sleep is always filed
  under Health / #sleep; mood uses the shared category/tag picker. No kind tabs
  — whatever opened it says which kind it is. Reached from
  Log sleep on Personal, or by a spoken night or mood that could not be sorted.
  Anything that is words falls back to the typed composer instead. Swipe down
  to dismiss.
- **Sleep Insights** — a stepped chronogram from lights-out to waking, with deep
  runs outlined in sage, plus a 14-night comparison.
- **Library** — reached from the two doors at the foot of Questions, **Private**
  and **Public**, each opening its own half, or from the menu. **Private** is
  your own questions, templates and routines, each with a Share; **Public** is
  what every account has shared, each with the name of whoever shared it and a
  ＋. Both halves are narrowed by category and tag, with the same rails as
  Questions, read off what is on that half. Sharing sends the wording, the
  shape and the category and tags it is filed under — as words, never ids —
  and never answers or places, under a name you choose the first time. Routine
  block times and question assignments are included in a routine definition.
  The ＋ opens a sheet that files the copy first: your own category and tags of
  the same names are already chosen, and can be changed; **Use theirs** makes
  the author's yours where you have not got them. A copy arrives switched off,
  so it does not start asking on its author's timetable. Anyone can browse
  `/library` without signing in. Every published item has a shareable
  `/library/<public-id>` link and a preview of its questions or routine blocks.
  **Use this in my journal** retains the chosen item through sign-in or the
  choice to continue on this device. Sharing needs a non-anonymous account.
  Public also includes **RA1 samples**, drawn from the same definitions as
  Profile's sample import: Meeting and Idea templates, Workday, Evening and
  Weekend routines, and the sample questions. These are bundled starters,
  available to every profile without publishing the sample journal's entries.
  A copy receives new ids and can be edited independently. Routine questions
  keep their block assignments; legacy anchored questions arrive switched off
  until reviewed. Community loading errors leave the starters available and
  offer a retry. Sample links use stable `/library/sample-…` paths.
  To publish these starters to Supabase, apply `supabase/seed-library.sql` as
  an administrator after the schema. It updates the same 36 definitions
  without creating auth users or touching private journals. Null authors mark
  these curated rows; client RLS permits only real users' own authored rows,
  so app users cannot create, edit or remove starters. The app reads published
  versions first, merges each starter once, and keeps bundled copies offline.
  Library reads time out after eight seconds so a stalled connection cannot
  prevent opening or copying a bundled starter.
  `sampleLibrary.test.ts` guards the generated SQL against the app definitions.
  Cloud writes and cleanup filters pin the journal owner's id, including when
  an account changes during a backup. A failed auth/network check is shown as
  a backup error rather than silently leaving the previous status on screen.
  `node scripts/check-public-library.cjs` compares every published starter with
  the exported definitions using the public key. `supabase/verify-library.sql`
  and `supabase/verify-cloud.sql` run rollback-only access and save/read checks
  as an administrator. They are also exercised by
  `node scripts/verify-supabase-sql.cjs` with a temporary PGlite installation in
  `artifacts/sql-validation`; that run is local PostgreSQL validation, not a
  live Supabase result.
- **Triggers** — routines and saved places on one page, narrowed by All /
  Routines / Places. Each place wears its kind as a drawn mark — home, work,
  gym, food, outdoors, social, errands, other — and once there are two kinds a
  menu of those marks sits over the list, each with its count; tapping one
  narrows the list, and the lit one says its word. A new place's kind is
  guessed from its name ("Beach walk" is outdoors) until a mark is tapped; a
  place saved from an entry's location is Other until given one.

## Design notes

- App-owned popups share one bottom-sheet frame: a dimmed context, a small side
  gutter, a rounded raised panel and a centred grip. The entry editor, deadline
  picker, conversations, notifications and timeline responses then supply only
  the controls inside it. The two conversations — an interview and the
  assistant — run edge to edge instead, and their top is a handle: pull the
  grip or the header up to fill the screen, down to bring it back to its own
  size, and down again to close it. A tap on the grip does the same as the
  pull up or back down.
- Pages share a 16px gutter and compact 12px vertical rhythm. Sentence fields
  begin at one line, grow with the answer, then scroll within the field.
- Popups start small and grow. The check-in opens as a sheet as tall as its
  question, grows as the answer fills in, and reaches full screen only when it
  needs the room, then scrolls inside; its progress meter and actions stay at
  the sheet's foot. Pulling it down — by the grip or the header — or tapping
  outside closes it, as Not now does.
- Every sheet and form ends the same way: small pills side by side in the
  middle — a tick to keep (always solid blue, a white tick on it; faded when
  there is nothing to save yet), a bin to throw away (solid once pressed, when
  the next press deletes), a cross to leave without keeping. No full-width
  Done, Save or File it bars. Where a form cannot be saved yet, a short line
  beside the tick says what is missing.
  `ActionPill` and `PillRow` draw them. Where a sheet also has a row of the
  record's own controls — an entry's date / place / task glyphs, the
  interview's deadline / task / place — the pills end that line at its right
  instead of standing centred under it, in their compact size so the glyphs
  and the pills share one line.
- Icons first, minimal text: a control is a glyph, a chip or a number, and
  what it does is on its accessibility label. No explanatory paragraphs on a
  form. A question's place settings are a row each — the place with its
  radius, a clock and the stay chips (`Off 15m 30m … …m`), Arrive / Leave /
  After stay with their glyphs, the delay as `Now +5m +10m … …m`, the day
  circles, and the bin. Mood and energy are one face and a word each.
- A place goes on an entry the way Samsung's reminder does it, on the
  composer, the entry editor and the interview alike (`PlaceField`): the pin
  opens a line with a **Pick a place** pill, and under it the saved places as
  chips — home, work and the gym first — then **Current location**, **Custom**
  and a cog that names a new place without leaving the entry. The pill and
  Custom both open a map (`PlacePicker`): search a name or an address, or drag
  the map until the pin is on it, or go to where the phone is; the tick takes
  what the pin rests on. Current location works in the web build too, from the
  browser's own fix — it cannot watch a place, but it can say where it is.
  A point inside a saved place's radius is that place; any other is saved as a
  new place only when its entry is. The map is OpenStreetMap's tiles drawn by
  the app itself (`TileMap`), so it needs no native module, no key in the APK
  and no new build, and it works on the web; its credit stays on the map.
- Anything a sentence can be typed into can be said into: every such field has
  a quiet microphone beside it (`VoiceField`), and what it hears is added after
  what is already typed. Wherever a field is drawn as a box, on every screen,
  the microphone floats inside it, at the corner where the typing ends
  (`boxed`; `boxed="compact"` for the small fields of a question's branches),
  and the talking screens' "Or type it" line holds its filled microphone at its
  end, with the tick after it. Numbers, dates, times, email and passwords are
  typed only.
- `#` tags from inside the words. On the interview's filing card, typing `#`
  in the name, the entry or the note opens a row of labels under that field —
  the journal's own (people are labels too), the people it has named, and the
  word typed as a new one — narrowing as you type. Picking one writes
  `#priya` into the words and files the entry under it; the Timeline draws it
  as the name, once. A `#` button sits beside each of those fields'
  microphones, inside the box, and puts the hash in at the cursor — a phone's
  keyboard keeps `#` a page away from the letters.
- A ＋ inside the fields adds lines to tick off. On the interview's filing
  card it sits under what was said, and in the entry editor under the note
  (`ChecklistField`): the ＋ adds a line and puts the keyboard on it, Next
  adds the one after, and a line left blank files nothing.
- Charts are hand-drawn SVG at 1px stroke — no fills, no gradients, no chart
  library.
- Filing comes first, on every form that writes, edits or sets up an entry:
  one row above the title — or, on the interview, on the title's own line
  beside it — drawn by one shared picker (the Timeline's filter included). The row offers the categories; once one is picked, its tags sit
  beside it on the same row — except on the interview's title line, where
  they wrap across the header's line below it. Everything under the filing is faded until a
  category and a tag are chosen, and comes up to full the moment they are.
  It is faded, not locked. No
  capture form has entry-type tabs or Personal / Professional tabs. Whatever
  opened it says the kind. None has an attached-task drawer either: a task is
  made from an entry, as its own record. And filing is picked, never asked:
  the Assistant shows the picker over its questions instead of ending on
  "Which category?" and "And which tags?". The rule is `RULES.md` §10.
- Sleep is fixed to **Health / #sleep**: existing nights are corrected on load
  and new or imported nights get those labels without asking.
- Categories are solid, tags are words, on every screen. A category is a pill
  filled with its own colour, with its icon and bare name (`Health`) in white. A
  tag is its icon and hashed name (`#meal`) in its own colour, with nothing
  behind them. The same holds when either is chosen in a picker. `TagWord`
  draws the read-only ones. Tags choose their icon on the Tags screen, the same
  way categories do. The rule is written out in `RULES.md` §10.
- One face: **Poppins**, at four weights, which is what carries the hierarchy.
  It is registered under weight-neutral names (`Sans`, `SansMedium`,
  `SansSemiBold`, `SansBold`) in `useFonts` in `mobile/App.tsx`, and every
  `fontFamily` in the app comes from `font` in `theme.ts` — so the face changes
  in those two places and nowhere else. A script face was loaded for the
  wordmark until the wordmark became a badge set in the app's own face.
- The bottom bar holds four tabs — Timeline, Personal, Professional, Insights
  — and a centre seat that is not a tab. Health used to hold a seat; it was
  never a part of a life of its own, so it reads as a section inside Personal
  now, on the same page as the mood and the meals it is about. Insights is
  empty for the moment: the seat is there, the page behind it says so, and
  nothing on it is invented. The centre seat carries
  the two things you open the app to do, which used to sit at opposite corners
  of the screen: a bell in the top right for what is waiting, and a microphone
  floating over the bottom right for saying something. One filled circle with
  the waiting count on it, and a gesture each: press it to answer what the
  badge is telling you, hold it for the capture dial — a menu that rises from
  the button, the seats you file with on the row above it. The day's
  unanswered questions used to stand stacked over those; they came off, and
  are answered in the check-in that raises them. It was two arcs swung out of a
  microphone that floated in the bottom-right corner; the microphone is the
  middle of the bar now, and an arc cannot be centred on it. They were briefly one sheet with
  both halves stacked, which made the commonest thing anybody does here cost a
  press and then a second press past a list nobody asked to read.
- The bar is a white capsule on a hairline, floating on the page's own shadow
  scale, with the selected tab on the palest wash of the accent. It was a dark
  capsule until it became the heaviest object on every screen.
- The navigation, that seat, and the header above them all float over the page
  and get out of the way of a deliberate downward read. They come back four
  ways: reverse direction, reach the top, reach the bottom, or simply stop for
  two seconds. The last two matter most — a page at its end has nothing left to
  read, and reaching for the microphone is the commonest reason to stop
  scrolling in the first place.
- The header is not sticky. The wordmark is worth a strip of a small screen
  while you are deciding what to do and none of it while you are reading, so it
  leaves upward on the same signal as the bar below, and the page scrolls up
  underneath it rather than being dragged along. It is white with a hairline
  under it, like the rest of the app — it was a black bar, the one inverted
  surface and the heaviest thing on every screen — so the RA1 mark carries its
  own black capsule, and the status bar keeps dark icons throughout.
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

Every write is queued to AsyncStorage in commit order, and the whole journal is
pushed up two seconds after writing stops. Cloud pushes also run in order, so a
slow older snapshot cannot finish after a newer one. The app is usable with no
signal; a failed backup leaves the local journal intact. `mobile/src/cloud.ts`
holds the mirror.

**A pull only ever happens into an empty journal** — a fresh install, a new
phone, a reinstall. A journal with only tags, templates or changed settings is
already in use and is not replaced. This is the part worth understanding, because it is a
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

Everything else is mirrored. The records the dashboard reads have tables with
a column per field, and each row's `extra` jsonb carries the fields without one
— a question's formats, filing, days, routine and place; an entry's tags,
deadline and aside. One `journal_state` row per account carries every part of
the journal without a table: categories and tags, templates, routines, places,
triggers, rules, the dial, the parts of the day, visits and trips.
`mobile/src/lib/cloudShape.ts` decides what goes where, and both catch-alls are
"everything not listed", so a field or part added later is saved without a
migration.

Not mirrored: this phone's own memory — `answered` and `skipped`, which
check-in prompts it has already raised (synced, one phone's skip would silence
the question on another); `discoverPlaces`, which turns on background
location; the all-notifications pause; and `trackLocation` and its timestamped
`locationHistory`. These are chosen or recorded per phone. Location goals sync.

Account → **Storage** shows the last backup and offers a manual one.

## Deploying

### 1. Supabase

Dashboard → **SQL Editor** → New query → paste [`supabase/schema.sql`](supabase/schema.sql) → Run.
It is idempotent, so re-running after edits is safe.

The app uses `tracker_` table names, including `tracker_ideas` and
`tracker_people`, so it can share a Supabase project with another app without
changing that app's records or policies. The selected project is **raw1
journal** (`eleywszucoclmnmhlazi`). Keep the local `.env`, EAS profiles and
hosting environment on the same project when releasing a new build.

Email sign-in works with the project's existing provider settings. To offer
cloud-backed guest sessions, enable **Authentication → Providers → Anonymous
sign-ins**. Local-only mode and public browsing work without enabling it.
Private journal tables are keyed to `auth.uid()` with row-level security
forced on, so with no session attached their API reads return zero rows.

The two library tables at the end of the file are the exception, on purpose:
`tracker_library_items` and `tracker_profiles` are readable without signing in, and
writable only by their owner from a non-anonymous account. Re-running the whole
file adds them to an existing project, adds `tracker_library_items.filing` to one made
before it, and tells the API to reload its schema — without that the app reports
"Could not find the table 'public.tracker_profiles' in the schema cache".

`python scripts/android-qa.py snapshot --name <step>` saves the QA emulator's
accessibility tree and screenshot under `artifacts/android-qa/`. It targets
only `emulator-5554`; the helper also supports tapping a visible label,
typing, swiping, Back and restarting the app. Release tests use a build with
`-PreactNativeArchitectures=x86_64` for this emulator; phone releases retain
the configured ARM64 architecture.

For a release smoke test, build from `mobile/android` with
`gradlew.bat :app:assembleRelease -PreactNativeArchitectures=x86_64 --init-script ../../scripts/android-release-qa.gradle`.
The init script gives this emulator build the separate
`us.raw1.personaltracker.qa` application ID, preserving the development
install and its data. Install its APK on `emulator-5554`, then run
`python scripts/android-smoke.py --offline` from the repo root. This checks
public browsing before sign-in, an offline entry save, cold-start recovery,
tab navigation and fatal runtime logs. It restores the emulator's network
and handwriting settings afterward and writes results under `artifacts/android-smoke/`.
Add `--samples` to check starter routine/template copying and persistence.
Authenticated publishing/copying and cloud backup also need a signed-in test
account; local-mode success does not verify those account flows.

For a signed phone APK, run from `mobile/android`:
`gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=1 --init-script ../../scripts/android-build-resources.gradle`.
The resource init script bounds native compilation to two compiler jobs and
one linker. Complete emulator tests before building on a busy machine.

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
| `OPENAI_TRANSCRIBE_MODEL` | `gpt-transcribe` (optional) |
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
