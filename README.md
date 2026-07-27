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

The proxy is optional. With it stopped the app is fully usable — the AI
features simply render nothing.

## Where the AI is

Two places, both built so that "say nothing" is a valid outcome.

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

Verified against the live API:

```
"ate a grain bowl and iced tea for lunch"    → meal / personal      (0.90, shown)
"redesign the onboarding flow"               → idea / professional  (0.90, shown)
"hmm not sure about that thing"              → 0.40, suppressed
14 flat nights at 7.4h                       → show: false
deep sleep 2.4h → 0.8h over 10 nights        → "Deep sleep has decreased from 2.4h to 0.8h over ten nights."
```

## Screens

- **Horizon Dashboard** — 50/50 vertical split, sage above, slate below,
  56px capture FAB centred exactly on the dividing line. Tapping the top half
  rises upward into Personal; the bottom half descends into Professional.
- **Personal Horizon** — sleep bars, an 8-tag emotion grid that saves on tap,
  meal log.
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
  sleep so the charts are legible on first launch; clear app data to see the
  empty states.

## Security

`server/.env` holds the OpenAI key and is gitignored. The key never reaches the
device — the app only ever talks to the proxy.

The key currently in that file was shared in plaintext, so treat it as
compromised and rotate it at
<https://platform.openai.com/api-keys> before this goes anywhere real.
