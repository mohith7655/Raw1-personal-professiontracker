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
| [Horizon design system](https://claude.ai/artifact/V4v7yzKM53nKszjPJLsHy7) | `theme.ts`, the shared components and the glyphs as a browsable reference, with the rules for using them — a hand-kept mirror, see rule 7 |
| `mobile/src/store.ts` | the journal itself, and the only thing that writes it |
| `netlify/functions/` | the AI proxy in production |
| `server/server.js` | the same proxy for local dev — its plumbing a hand-kept mirror, its prompts read from `netlify/functions/lib/ai.mjs` |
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
entry files; `PlaceField` is where an entry's place is set, its map
`PlacePicker`; `Talk` holds the vocabulary both talking screens use; `fileEntry`
is what an answer becomes; `ActionPill` in a `PillRow` is how a sheet ends — a
tick to keep, a bin to throw away, a cross to leave, centred, with the words on
the accessibility label rather than on a full-width bar. `VoiceField` is a text
field — the owner's call is that anything a sentence can be typed into can be
said into, so it carries its microphone beside it — inside it, where the field
is drawn as a box (`boxed`, the owner's call of 1 Oct: never a border on the
field with the microphone standing outside it); a bare `TextInput` is for a
number, a date, a time, an email or a password, and nothing else. A second one
of any of these is not a new feature, it is a fork.

**A copy needs a reason written next to it.** Sometimes two runtimes force a
mirror — `server/server.js` mirrors the plumbing of `netlify/functions/lib/ai.mjs`
so local dev and production behave alike. That is allowed. What is not allowed
is leaving the mirror unguarded: name in a comment what keeps the two in step,
and add a test that fails when they part. Without one they part silently — the
assistant's prompt did, until 30 Sep, when the local server stopped keeping its
own prompts and began reading production's (`proxyPrompts.test.ts`). Where one
side can read the other, do that instead of copying.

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

**Do not inline a copy of a shared component.** `QuestionsScreen` imported
`TriggerBuilder`, `PlaceFields` and `WhenKind`, rendered none of them, and built
its own pickers instead — leaving the import as a fossil pointing at the
component it replaced, until all three were deleted on 30 Sep. Either use the
shared one, improve the shared one, or delete it. Never all three at once.

**Check the routing table before adding a screen.** Two pages that answer the
same question is the most expensive kind of duplication here, because each one
teaches the person a different way to do the same thing.

**Ask one question at a time.** Show only the current unanswered prompt; a
previous answer may stay visible as context. Keep free-text answers in the
compact inline layout used by [Samsung Reminder](https://galaxystore.samsung.com/detail/com.samsung.android.app.reminder):
a status circle, an unboxed field and a trailing check. Optional follow-ups
appear as separate steps instead of being stacked under the current question.
The field starts at one line and grows with what is typed.

**A popup starts small and grows.** The owner's call, said more than once
(30 Sep): a popup opens as tall as what is in it, grows as its details are
filled in, and reaches full screen only when it needs the room — then scrolls
inside. Never a full-screen page for one question and one empty line. The
check-in is a `BottomSheet` sized this way, with its progress and actions at
the sheet's foot; nothing in a sheet's middle may stretch (`flex: 1`,
`flexGrow`) to fill the screen. The conversation sheets — the interview and
the assistant — run edge to edge and are pulled to the size wanted (1 Oct):
up to fill the screen, down to their own size, down again to close, by the
grip or the header (`ConversationSheet`, `SheetPull`).

**Icons first, minimal text.** The owner's call (30 Sep), for every screen from
now on: a control is a glyph, a chip or a number, not a sentence. No
explanatory paragraphs on a form — no "Getting to the office starts the
clock…" under a picker — and no section heading that repeats the control
under it. What a control does goes on its `accessibilityLabel`, where a screen
reader finds it and it costs no room. A heading is one or two words, or a
glyph; a note is a few words at most, and only where the screen would
otherwise be wrong. Modern and compact over explained: if a layout needs a
paragraph to be understood, change the layout. The doc comments in the code
are where the reasons live — see rule 5.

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

Page and form geometry uses the semantic spacing in `theme.ts`'s `layout`:
16px page gutters, a 12px page start and section rhythm, and 8px control gaps.
Compact fields grow with their text rather than reserving a large empty box;
long answers scroll inside the field once it reaches half the viewport.

**Read the design system before you style anything.** The
[Horizon design system](https://claude.ai/artifact/V4v7yzKM53nKszjPJLsHy7) is
`theme.ts` with its reasons attached: every token by its code name, the shared
components with their props, the glyphs, the page and sheet layouts, and a list
of patterns in the code not to copy. Its README opens with a ten-point list;
run it before adding a style. Where it and `theme.ts` disagree, `theme.ts` wins
and the design system is stale.

It is a hand-kept mirror, and no test can reach it — it lives on the owner's
claude.ai account, not in this repo. So the change that edits `theme.ts`, a
shared component's props, or a glyph also updates the design system, the same
way a screen change updates the README. A tool that cannot open the link
follows this file and `theme.ts`, which say the same thing.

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

## 10. Filing comes first, and there is only one of it

The owner's call, and it holds on every screen.

**Filing first, above the title, on one row.** Every form that writes or
edits an entry, or sets up something that files one (a template, a routine,
a place, a reminder), opens with the shared filing control. It goes above the
title, above even the sheet's own header, and only then come the title, the
words, the questions and the tools. The one other place it may stand is on
the title's own line, in the header beside it (`ScreenHeader`'s `beside`) —
the owner's call for the interview sheet, 29 Sep, so a small sheet does not
spend two rows on one line's work. Either way nothing but the title comes
before it. The control is one row: the categories,
and once one is picked, its tags beside it on that same row. Never a second
Tags row under the Categories. The one exception is the title's line: there
the category stays beside the title and its tags go on the header's line
below it, the header's full width (`FilingPicker`'s `tagsBelow`) — the owner's
call, 30 Sep, because a third of a phone held two tags and hid the rest. The
tags wait for the category; nothing else waits. Never hide the row in a drawer
or a folded header, and never make it wait for a title.

- **The rest fades until it is filed.** Wrap everything after the filing in
  `AfterFiling`. It draws the rest at `opacity.waiting` until `filingDone`
  says a category and a tag are chosen (or a category alone, when the journal
  has no tag to give). Faded, never locked: an entry nobody filed is still
  filed under nothing. Read-only filing (a check-in answer that files as its
  question does) and filters use the picker without the fade, because there
  is nothing to choose or nothing being filed.
- **One control.** `FilingPicker` draws category and tag choice everywhere,
  filters included. `EntryFiling` adapts a flat list of saved tag ids to it.
  Nothing else draws a category or tag picker; `CategoryPicker` and `TagRow`
  were second ones and are gone. The one other way a tag goes on is `#`
  typed in the words (the owner's call, 1 Oct): a `VoiceField` given the
  record's filing (`tagging`) offers labels under itself (`HashRail`) and
  puts the one picked on that same filing, where the picker shows it and
  takes it off. It never offers a category.
- **Sleep is fixed to Health / #sleep.** Nights do not ask for filing: their
  category and tag are set on creation, restored on import, and legacy sleep
  records are corrected on load. The read-only labels still use `EntryFiling`.
- **No second set of categories.** A row of kind pills (Idea / Task / Meeting /
  Meal / Person) or Personal / Professional tabs on a capture form reads as a
  second set of categories, and in practice it was one. Whatever opens the form
  (a seat on the dial, Custom, a template, Log sleep) says which kind it is,
  and the form does not ask again. Words go to the one typed composer;
  `SleepMoodCapture` takes only the two kinds that are not a sentence.
  Correcting a kind the assistant sorted, and the one "file this as a task"
  toggle, are not filing and may stay.
- **Asked once.** Filing is picked on the picker, never asked for as well. The
  Assistant's runs used to end on "Which category?" and "And which tags?" with
  the picker for both already on screen; neither a question nor a slash command
  asks for filing now, and an entry nobody filed is filed under nothing, as it
  is in the composer.
- **No attached-tasks drawer.** A task is its own record with its own deadline,
  made from an entry through "make a task out of this". It is never a list
  hanging off another entry's form.
- When a filing control is replaced, delete the old one in the same change:
  its state, handlers, styles, tests, and every rule or README line that
  describes it.

Categories and tags are drawn the same way on every screen:

- **A category** shown anywhere, or chosen in a picker, is a **solid pill in its
  own colour**, with its icon and its bare name (`Health`) in `color.onAccent`.
  The fill is `solid(tag.color)` from `theme.ts`.
- **A tag** is **its icon and its hashed name (`#meal`) in its own colour, with
  no background**. Never a fill or a wash, not even when chosen. In a picker, a
  chosen tag may add a hairline outline in its colour, and nothing more.
- A category or tag that is merely **on offer** in a picker keeps that picker's
  quiet unchosen look. That is how you can see which one is chosen.
- Read-only filing goes through `components/TagWord.tsx`: `heading` for a
  category, nothing for a tag. Do not hand-draw an icon and a word again.
- Every icon shows. A category or tag without its icon beside it is a bug.

---

## Before you call it done

1. Did I grep for an existing one before writing a new one?
2. If it is a page — is it in the `Screen` union in `App.tsx`?
3. Did I delete what this replaces, along with its test and its doc comment?
4. Any imports, exports or files this left with no caller?
5. Raw hexes, radii, font sizes, spacing or opacities that should be tokens?
   Did I run the design system's ten-point list?
6. `npm --prefix mobile run typecheck` and `npm --prefix mobile test` — both
   run, both reported honestly?
7. Does the README still describe the app I just changed? If I touched
   `theme.ts`, a shared component's props or a glyph, does the design system?
8. Is filing the first thing on the form, above the title (or on its line,
   beside it, through `ScreenHeader`'s `beside`), through the shared
   picker, with the rest behind `AfterFiling` and no kind tabs posing as
   categories? Any category drawn without its solid fill, or any tag drawn
   with one?

---

## What these rules found — audit of 17 Sep 2026

A worklist, not a permanent record. Delete each row as it is fixed; when the
table is empty, delete the table.

### Duplication

| What | Where | Cost |
| --- | --- | --- |
| **Five hand-rolled bottom sheets** | `MoreMenu`, `Select`, `SleepMoodCapture`, `TimePicker`, `TimePicker.web` — `DueSheet`, `EntryActions`, `NotificationsSheet` and `ResponsesSheet` have moved onto `BottomSheet` | five scrim colours for one black, beside the `color.modalScrim` token that already exists: `rgba(17,24,39,0.35)` ×4, `rgba(17,24,39,0.42)` ×1, `rgba(15,23,42,0.35)` ×1, `rgba(15,23,42,0.45)` ×1, `rgba(15,23,42,0.55)` ×1 |
| **Parallel state machines** | `lib/intake.ts` (995) and `lib/sorted.ts` (636) | same surface — `withCategory`, `withTags`, `peopleNamed`, `entriesOf`, `blocking`, `toggleTag` — and `withTags` is the same three lines over two container shapes. Either share the parts that are genuinely the same, or write at the top of both why they cannot be. |
| **Four pressed opacities** | app-wide | `0.7` ×20, `0.6` ×17, `0.75` ×7, `0.85` ×1 — one token |
| **Type off the scale** (29 Sep) | app-wide; worst `QuestionsScreen` (77), `CheckInTimeline` (43), `TimelineScreen` (28) | about 400 inline `fontSize` values beside or instead of a `type.*` style — `11` ×99, `12` ×98, `10` ×56, `13` ×34, `14` ×30. The scale has no 10, 11, 12 or 13: either those sizes earn a place in `type`, or they move to the nearest style. |
| **Spacing as literals** (29 Sep) | app-wide | `space()` has no callers. Scroll views clear the tab bar with `120` (the dashboards, Insights) or `160` (Timeline) where `insets.bottom + nav.scrollClearance` exists. |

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
- **Five text fields with no microphone yet** (29 Sep). They save on blur or
  keep no state of their own, so a microphone beside them would blur the field
  and file it before the words arrived: the day-part name in `CheckInTimeline`
  and a question in `TemplatesScreen` (uncontrolled, saved on end-editing), and
  the reminder name in `AccountScreen`, the time name in `TriggersScreen` and
  the inline idea in `ProfessionalHorizon` (saved on blur). Each wants a draft
  held in state and saved on Done, then a `VoiceField`.
- **The app icons are Expo's template art** (29 Sep). `mobile/assets/icon.png`,
  the adaptive set, `splash-icon.png` and `favicon.png` are unchanged since
  the first commit — a blue chevron and a ring grid, not an RA1 mark — and the
  app answers to three names: RA1 Life on screen, Personal Tracker in
  `app.json` and on the sign-in screen, Horizon in the build files. The owner's
  call; until then, don't use the icons as a logo inside the app.
