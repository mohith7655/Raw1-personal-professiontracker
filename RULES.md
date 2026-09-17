# House rules

How code gets written in this repo. Three rules carry most of the weight — one
thing lives in one place, one page has one job, and anything the running app
does not reach gets deleted — and the rest is how those hold up under pressure.

Every rule below is here because this codebase broke it somewhere. The
violations are listed at the end, with line counts, so the rules read as a
description of real work rather than as advice.

---

## The map

| Where | What |
| --- | --- |
| `mobile/` | the Expo app — everything the phone runs |
| `mobile/App.tsx` | the routing table: the `Screen` union is the list of pages that exist |
| `mobile/src/screens/` | one page each |
| `mobile/src/components/` | anything two screens share |
| `mobile/src/lib/` | pure logic, no React, tested directly |
| `mobile/src/theme.ts` | every colour, radius, font and shadow in the app |
| `mobile/src/store.ts` | the journal itself, and the only thing that writes it |
| `netlify/functions/` | the AI proxy in production |
| `server/server.js` | the same proxy for local dev — a hand-kept mirror |
| `supabase/schema.sql` | the cloud mirror of the journal |

Two commands, both from the repo root, and both have to pass before anything is
finished:

```
npm --prefix mobile run typecheck
npm --prefix mobile test
```

Expo 57 changed things. Read <https://docs.expo.dev/versions/v57.0.0/> before
writing against an Expo API rather than recalling how it used to work.

---

## 1. One thing, one place

**Grep before you write.** The thing you are about to build usually exists.
`DueSheet` is the deadline, everywhere one is set; `FilingPicker` is where an
entry files; `Talk` holds the vocabulary both talking screens use; `fileEntry`
is what an answer becomes. A second one of any of these is not a new feature, it
is a fork.

**A copy needs a reason written next to it.** Sometimes two runtimes force a
mirror — `server/server.js` deliberately mirrors `netlify/functions/lib/ai.mjs`
so local dev and production behave alike. That is allowed. What is not allowed
is leaving the mirror unguarded: name in a comment what keeps the two in step,
and add a test that fails when they part. Without one they part silently —
`ASSISTANT_SYSTEM` already has.

**A constant said twice is a constant that will disagree.** Which kinds can owe
a deadline was written out three times before it moved into `lib/fileEntry.ts`.
If two files need the same fact, one of them owns it and the other imports it.

**Shared furniture belongs in a component or a token.** Eleven components
hand-roll the same bottom sheet — `Modal`, scrim, grip, rounded top, a Done
button — and fifteen draw a scrim of their own, in four different blacks. That
is one component nobody has written yet, not eleven implementations of good
taste.

**CSS and style declarations have one owner.** Before adding a `StyleSheet`
rule, style object, utility class, colour, spacing value, shadow, or responsive
rule, search for the existing equivalent. Reuse the component or a named theme
token; if the repeated pattern needs a name, extract it. Do not create a second
selector or near-identical style block for the same visual element. Platform
variants are allowed only when the platform genuinely requires different
behaviour, and the reason must be documented beside the variant.

---

## 2. One page, one job

**`App.tsx` decides what a page is.** If a screen is not in the `Screen` union
and not rendered by that switch, it is not part of the app, whatever the file
tree suggests.

**Replacing a page means deleting the old one in the same change.** Not next
week. `Overview.tsx` and `CalendarTab.tsx` were both superseded — by the two
dashboards and by `CalendarScreen` + `DayDetail` — and both are still here, over
a thousand lines of screens nothing can open, still being edited by people who
think they matter.

**Do not inline a copy of a shared component.** `QuestionsScreen` imports
`TriggerBuilder`, `PlaceFields` and `WhenKind`, renders none of them, and builds
its own pickers instead — leaving the import as a fossil pointing at the
component it replaced. Either use the shared one, improve the shared one, or
delete it. Never all three at once.

**Check the routing table before adding a screen.** Two pages that answer the
same question is the most expensive kind of duplication here, because each one
teaches the person a different way to do the same thing.

---

## 3. Delete the room when you remove the door

**Unused means deleted, in the same commit that made it unused.** Not commented
out, not kept "for reference" — git has the reference.

**A test is not a user.** `TagManager` and `Ring` are reachable from nothing but
their own test files, which makes them look alive to the suite and to anyone
grepping. A component that only its test renders is dead code with an alibi.

**Delete the test with the thing.** And check what falls out behind it — but
check rather than assume: `lib/tagUse.ts` serves `TagManager` *and*
`QuestionsScreen`, so it survives the deletion.

**Test-only exports are fine in `lib/`, not in components.** Exporting
`splitTasks` or `dueLabel` so a test can reach the logic directly is how this
codebase tests its thinking, and there are forty-odd such exports doing honest
work. Exporting a *component* that only a test mounts is the different thing
described above.

**Unused imports count.** There are 41 of them. One of them —
`MicButton` in `InterviewScreen` — is mocked by that screen's test, so a test
maintains a lie about what the screen uses.

---

## 4. The compiler is the only automatic guard

There is no ESLint and no Prettier here. `tsconfig.json` has `strict: true` and
nothing else, which is precisely why 41 unused imports accumulated without
anyone noticing.

Once the list at the end is cleared, turn on the two flags that make rule 3
enforce itself rather than rely on discipline:

```json
"noUnusedLocals": true,
"noUnusedParameters": true
```

Until then, both commands at the top of this file pass before you call anything
done. Report what they actually said — a failing test named out loud is worth
more than a green summary that skipped it.

*Known flake, not a regression:* the first test in
`InterviewScreen.test.tsx` occasionally fails with ``render` function has not
been called`` when all 78 suites run in parallel — a 5-second Jest timeout
during cold module load. It passes alone and it passes on a quiet machine.

---

## 5. Write why, never what

This codebase explains itself unusually well, and that is its most valuable
property. Keep it.

- A doc comment says **why this shape** and **what was rejected** — see
  `FilingPicker`, `DueSheet`, `SlashMenu`. It never restates the code.
- Match the density of the file you are in. A one-line helper does not get
  fifteen lines of prose; a control that three screens depend on does.
- Tests are sentences. `it('files the deadline it was given, and dates the
  entry by it')`. The describe block explains what would break if the rule
  stopped holding.
- **A comment that has gone false is a bug.** `TagManager`'s own header claims
  it is "reachable from the Questions screen and from inside a check-in".
  Neither door exists any more. If you move a route, fix every comment that
  names it.

---

## 6. Files stay findable

**One exported component per file, named like the file.** Helpers private to it
sit below it.

**A screen over ~800 lines is asking to be split.** `QuestionsScreen.tsx` is
5,874 lines holding 19 components, six helpers and 13 unused imports. Nobody can hold that in
their head, which is how it came to contain its own private copy of the trigger
builder. When you touch a file that size, leave it smaller than you found it —
lift one self-contained component into `components/` and take its styles with
it.

**Platform variants are the one legitimate duplicate filename.**
`TimePicker.tsx` / `TimePicker.web.tsx`, `places/index.ts` /
`places/index.native.ts`, `health/index.ts` / `health/index.android.ts`. Metro
picks these by extension — they are not dead and they are not forks. Anything
else that appears twice is a fork.

---

## 7. Tokens, not raw values

`theme.ts` owns `color`, `radius`, `font`, `hairline`, `lift` and `type`. A hex
code, a pixel radius or a font name typed directly into a component is a value
that will not follow the next design change.

The theme's own comment about `sunken` says it best: five different greys were
all saying "sink this surface slightly", and no two of them matched. The same
rot is spreading now in the scrims (four values for one black) and in pressed
states (`0.6`, `0.7`, `0.75`, `0.85` for one press). If a value repeats in three
files, it is a token.

---

## 8. Docs are part of the change

The `README` is the app's description of itself and it has drifted: **Design
notes** still promises "sharp corners everywhere (4px only on buttons)" and "no
drop shadows at all" against a theme built on 16px cards and `lift.raised`, and
still names Fraunces and Inter when `App.tsx` loads Poppins and Dancing Script.
**Screens** describes pages in terms the current app no longer uses.

A change that adds, removes or renames a screen, a flow or a design rule edits
the README in the same commit. Documentation that lies is worse than none,
because it is trusted.

---

## 9. Secrets and artefacts

- `server/.env` holds the OpenAI key and is gitignored. The key in it was shared
  in plaintext — the README says to treat it as compromised and rotate it. It
  still wants rotating.
- The device never talks to OpenAI. It talks to the proxy. Keep it that way.
- `*.apk` and `*.aab` are gitignored. Builds land in the repo root as
  `horizon-<version>-<date>-release.apk`, with `horizon-latest-release.apk`
  pointing at the newest. Build only when asked.

---

## Before you call it done

1. Did I grep for an existing one before writing a new one?
2. If it is a page — is it in the `Screen` union in `App.tsx`?
3. Did I delete what this replaces, along with its test and its doc comment?
4. Any imports, exports or files this left with no caller?
5. Raw hexes, radii or opacities that should be tokens?
6. `npm --prefix mobile run typecheck` and `npm --prefix mobile test` — both
   run, both reported honestly?
7. Does the README still describe the app I just changed?

---

## What these rules found — audit of 17 Sep 2026

A worklist, not a permanent record. Delete each row as it is fixed; when the
table is empty, delete the table.

### Dead — reachable from nothing (1,839 lines)

| File | Lines | Why it is dead |
| --- | --- | --- |
| `mobile/src/screens/CalendarTab.tsx` | 521 | superseded by `CalendarScreen` + `DayDetail`; no import anywhere |
| `mobile/src/screens/Overview.tsx` | 502 | superseded by `PersonalDashboard` / `ProfessionalDashboard`; named only in a comment in `notify.ts` |
| `mobile/src/components/TagManager.tsx` | 519 | superseded by `TagsScreen`; imported only by its own test |
| `mobile/src/components/__tests__/TagManager.test.tsx` | 104 | the alibi above |
| `mobile/src/components/SegmentedTabs.tsx` | 132 | named only in a comment in `BottomNav.tsx` |
| `mobile/src/components/Ring.tsx` | 61 | no reference at all |

Dead within a live file: `TriggerBuilder`, `PlaceFields` and `WhenKind` in
`components/TriggerBuilder.tsx` are rendered nowhere — only the helpers
(`placeLine`, `defaultLabel`, `emptyPlaceWhen`, `placeReady`) are used, by
`QuestionsScreen`. `MicRow` in `components/MicButton.tsx` has no caller.

### Duplication

| What | Where | Cost |
| --- | --- | --- |
| **Nine AI system prompts held twice** | `server/server.js` ↔ `netlify/functions/lib/ai.mjs` | eight are still identical; **`ASSISTANT_SYSTEM` has already drifted** — 3,975 chars locally against 4,921 in production. Production knows a `log` act that local dev has never heard of, and local dev still offers a `note` act production dropped. Anyone testing the assistant against `node server/server.js` is testing a different assistant from the one that ships. |
| **Eleven hand-rolled bottom sheets** | `DueSheet`, `EntryActions`, `MoreMenu`, `NotificationsSheet`, `ResponsesSheet`, `Select`, `TagManager`, `TalkTools`, `TimePicker`, `TimePicker.web`, `UniversalCapture` — and four more draw a scrim without a grip | four scrim colours for one black: `rgba(17,24,39,0.35)` ×6, `rgba(17,24,39,0.42)` ×3, the same value respaced ×1, `rgba(15,23,42,0.45)` ×1 |
| **Parallel state machines** | `lib/intake.ts` (995) and `lib/sorted.ts` (636) | same surface — `withCategory`, `withTags`, `peopleNamed`, `entriesOf`, `blocking`, `toggleTag` — and `withTags` is the same three lines over two container shapes. Either share the parts that are genuinely the same, or write at the top of both why they cannot be. |
| **Four pressed opacities** | app-wide | `0.7` ×20, `0.6` ×17, `0.75` ×7, `0.85` ×1 — one token |

### Hygiene

- **41 unused imports** across 17 files. Worst: `QuestionsScreen.tsx` (13),
  `lib/prompts.ts` (6), `CheckIn.tsx` (5). `InterviewScreen`'s unused `MicButton` is
  mocked by its own test.
- **91 exported symbols with no caller outside their own file** — mostly types
  that never needed exporting (`lib/dialLayout.ts` alone exports ten unused
  constants). Type-only leakage is cheap to fix and cheap to ignore; do it when
  you are already in the file.
- **`tsconfig.json` has no `noUnusedLocals`.** Turn it on once the two items
  above are cleared, or this section grows back.
- **README drift** — see rule 8.
