# Current Application Structure and Services

Scope: source code and configuration present in this repository, reviewed on
17 September 2026. This is not a check of the live Netlify, Supabase, Google,
or OpenAI accounts. Where project keys are required, this report identifies the
configuration dependency rather than asserting that the service is live.

## Executive summary

Personal Tracker is a TypeScript Expo SDK 57 application for Android, iOS, and
web. It records personal wellbeing and professional work in one local journal,
then presents the data in separate personal and professional views. The phone
is deliberately local-first: AsyncStorage is the source of truth and Supabase
is an authenticated cloud mirror. AI, maps, health, location, and notification
capabilities are additive; core manual journaling remains usable without them.

    Expo mobile/web app
    |- AsyncStorage                         local journal; source of truth
    |- Supabase Auth + Postgres              account and cloud mirror
    |- Local Node proxy or Netlify functions
    |  |- OpenAI                            AI, transcription, and text-to-speech
    |  \- Google Maps APIs                  geocoding and static route maps
    \- Native Expo integrations
       |- Health Connect (Android)          health readings
       |- Location + Task Manager           geofences and background place discovery
       |- Notifications                     local reminders and prompts
       \- Audio                             voice recording and playback

## Repository layout

| Location | Responsibility |
| --- | --- |
| mobile/ | Expo application, native configuration, assets, tests, and Android project. |
| mobile/App.tsx | Root shell: auth/hydration, local-to-cloud sync scheduling, navigation state, overlays, and notification handling. |
| mobile/src/screens/ | Full-page views and dashboards. |
| mobile/src/components/ | Reusable UI, capture controls, sheets, charts, and controls. |
| mobile/src/lib/ | Pure journal, parsing, sorting, prompt, timeline, and derived-metric logic. |
| mobile/src/health/ | Health Connect implementation and web/non-Android fallback. |
| mobile/src/places/ | Place lookup, geofencing, arrival actions, and background location discovery. |
| mobile/src/store.ts | In-memory journal store backed by AsyncStorage, scoped to the selected account. |
| mobile/src/cloud.ts | Supabase mapping, pull, debounced push, and cloud-sync status. |
| mobile/src/ai.ts | Resilient client for all AI and map API routes. |
| netlify/functions/ | Production serverless API handlers. lib/ai.mjs contains the shared OpenAI transport and prompts. |
| server/server.js | Zero-dependency Node 20 local-development proxy for the AI routes. |
| supabase/schema.sql | Postgres schema, indexes, triggers, row-level security policies, and dashboard view. |
| mobile/seed.js, mobile/seed2.js | Standalone, manually run Supabase sample-data scripts; they are not registered npm scripts. |

## Running application surface

mobile/App.tsx owns the currently reachable full-page routes:

| Area | Live pages/features |
| --- | --- |
| Main shell | Dashboard with personal, health, timeline, and professional tabs; header, notification sheet, capture dial, composer, voice capture, assistant, and check-in overlays. |
| Personal | Personal dashboard/horizon, sleep insights, calendar, day detail, and metric detail. |
| Professional | Professional dashboard/horizon, calendar, day detail, and metric detail. |
| Journal management | Timeline, category log, tags, standing questions, triggers/routines, and interview templates. |
| Account | Authentication, local/cloud mode, sync status, and reminder/notification controls. |

The journal covers sleep, moods, meals, people/follow-ups, ideas, tasks and
deadlines, meetings, projects, day metrics, water, tags, routines, questions,
place triggers, and interview templates. Voice capture can transcribe a single
entry or extract several entries from a spoken update.

## Data and synchronization

- **Local storage:** AsyncStorage persists one journal per account scope. It is
  the authoritative copy, so a network failure does not block writing.
- **Authentication:** the app supports email/password, anonymous Supabase
  accounts, and a device-only local mode.
- **Cloud mirror:** cloud.ts pushes debounced local changes to Supabase. It
  pulls only into an empty local journal, avoiding automatic conflict merges.
  Two populated devices therefore do not merge; the most recent push becomes
  the cloud copy.
- **Supabase data:** nights, day_metrics, emotions, meals, people, ideas, tasks,
  meetings, projects, asks, break_schedule, and settings. The schema applies
  per-user row-level security.
- **Non-synced UI state:** the short-lived record of prompts already seen on a
  device is intentionally retained locally, rather than suppressing prompts on
  another device.

## External services and device services

| Service | Use | Configuration/status boundary |
| --- | --- | --- |
| Supabase | Auth and Postgres journal mirror. | Requires EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. The app falls back to local-only mode when not configured. |
| OpenAI | Classification, sleep insight, spoken-entry extraction/segmentation, meeting and day summaries, assistant turns, interview questions/composition, transcription, and text-to-speech. | Key remains server-side as OPENAI_API_KEY; default models are gpt-4o-mini, gpt-4o for deeper segmentation, gpt-4o-mini-transcribe, and gpt-4o-mini-tts. |
| Netlify | Web hosting, Expo web build, and production serverless endpoints. | netlify.toml builds mobile/dist, routes /api/* to functions, and configures SPA fallback and security headers. |
| Local Node proxy | Local development alternative to the deployed AI proxy at port 5173. | server/server.js; requires the OpenAI environment variables in server/.env. |
| Google Maps Platform | Server-side geocoding/reverse geocoding and static maps used by travel/place features. | Netlify-only geocode and staticmap functions require GOOGLE_MAPS_API_KEY; platform geocoding is the fallback. |
| Expo EAS Updates | Over-the-air update configuration. | app.json contains an EAS project ID and production update URL. |
| Android Health Connect | Reads sleep, activity, heart, oxygen, hydration, and related health metrics. | Android only, opt-in and permission-gated through react-native-health-connect. |
| Expo Location + Task Manager | Foreground/background location, geofences, arrival actions, and place discovery. | Native-only; background location and foreground-service permissions are declared in app.json. |
| Expo Notifications | Local daily, follow-up, deadline, routine, place, and workout reminders. | Local notifications only; no remote push provider is configured. |
| Expo Audio | Records voice entries and plays AI-spoken interview prompts. | Microphone permission is declared in app.json; transcription still requires the proxy. |

The production API routes are classify, sleep-insight, segment, transcribe,
extract, summarise, day-summary, interview, assistant, speak, geocode, and
staticmap. The local Node proxy implements the OpenAI-backed routes; map routes
are supplied by Netlify functions.

## Package inventory

### Runtime dependencies

| Package(s) | Current purpose |
| --- | --- |
| expo, react, react-native | Core Expo and React Native runtime. |
| react-dom, react-native-web, @expo/metro-runtime | Expo web target and Metro web runtime support. |
| @react-native-async-storage/async-storage | Local journal persistence and Supabase session persistence. |
| @supabase/supabase-js, react-native-url-polyfill | Supabase client, authentication, and database synchronization. |
| expo-audio | Voice recording and audio playback. |
| expo-notifications | Local scheduled notifications and response handling. |
| expo-location, expo-task-manager | Native geolocation, background location updates, and geofencing tasks. |
| react-native-health-connect | Android health-data reads. |
| expo-file-system, expo-document-picker | Importing/reading travel timeline data and related file handling. |
| @react-native-community/datetimepicker | Native date/time control used by TimePicker. |
| react-native-safe-area-context | Safe-area layout. |
| react-native-svg | In-app icons and hand-drawn charts. |
| expo-font, @expo-google-fonts/poppins, @expo-google-fonts/dancing-script | Loaded typefaces used by the current root app. |
| expo-status-bar | Status-bar control. |
| expo-asset | Asset plugin/configuration support. |
| expo-build-properties | Android native build configuration; currently sets minimum SDK 26. |
| expo-dev-client | Development-build support. |
| expo-updates | Installed for EAS update support; no direct source import was found. |

### Installed packages needing a deliberate keep/remove decision

- @expo-google-fonts/fraunces, @expo-google-fonts/inter, and
  @expo-google-fonts/jetbrains-mono have no source import outside package
  metadata. App.tsx currently loads Poppins and Dancing Script instead.
- expo-updates, expo-dev-client, expo-asset, and @expo/metro-runtime may be
  required through Expo build/configuration rather than direct app imports.
  Keep them only if their configured build/update role is still desired; do not
  remove them solely on a text-search result.

### Development dependencies

| Package(s) | Current purpose |
| --- | --- |
| typescript, @types/react | Strict TypeScript checking. |
| jest, jest-expo, @types/jest | Jest test runner and Expo test environment. |
| @testing-library/react-native, test-renderer | Component test rendering and interaction assertions. |
| @react-native-community/cli | React Native development/build tooling. |

There are no production npm dependencies at the repository root. The local
proxy and Netlify functions rely on Node 20 built-ins (http, fetch, and Buffer),
which keeps the backend dependency-free.

## Current risks and maintenance notes

1. The root README.md contains older descriptions that disagree with current
   source—for example, App.tsx actively invokes cloud pull/push while older
   README text says table sync is not active. Treat the source and this report
   as the current-state reference until the README is reconciled.
2. mobile/seed.js and mobile/seed2.js contain embedded Supabase connection
   details and plaintext sign-in credentials. They should be moved to ignored
   environment variables, the exposed password should be rotated, and the
   scripts should be kept out of version control if they are only local tools.
3. The live routing table does not include Overview.tsx, CalendarTab.tsx,
   TagManager.tsx, SegmentedTabs.tsx, or Ring.tsx. These are candidates for the
   old-version cleanup described in RULES.md; remove a candidate only after
   confirming that no active feature, test, or documentation still needs it.

## Verification basis

Reviewed: mobile/App.tsx, mobile/package.json, mobile/app.json,
mobile/src/{ai,auth,cloud,store,supabase,notify}.ts, the health and places
modules, netlify.toml, all Netlify function names, server/server.js,
supabase/schema.sql, and both seed scripts. No external account credentials,
deployment health, or production data was accessed.

