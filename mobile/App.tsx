// Deep imports: the package root re-exports every weight and italic, which
// drags megabytes of unused .ttf into the bundle.
import { Poppins_400Regular } from '@expo-google-fonts/poppins/400Regular';
import { Poppins_500Medium } from '@expo-google-fonts/poppins/500Medium';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins/600SemiBold';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { initAuth, useAuth } from './src/auth';
import { AppHeader } from './src/components/AppHeader';
import { BottomNav, type Tab } from './src/components/BottomNav';
import { CheckIn } from './src/components/CheckIn';
import { CheckInNudge } from './src/components/CheckInNudge';
import { ConversationSheet } from './src/components/ConversationSheet';
import { FloatingChrome, FloatingChromeProvider } from './src/components/FloatingChrome';
import { WorkoutNudge } from './src/components/WorkoutNudge';
import { AssistantScreen } from './src/screens/AssistantScreen';
import { EntryComposer } from './src/components/EntryComposer';
import { MoreMenu, type MoreDestination } from './src/components/MoreMenu';
import { NotificationsSheet } from './src/components/NotificationsSheet';
import { toast, ToastHost } from './src/components/Toast';
import { SleepMoodCapture, type SleepMoodIntent } from './src/components/SleepMoodCapture';
import { VoiceEntry } from './src/components/VoiceEntry';
import { CaptureDial } from './src/components/CaptureDial';
import { dayKey, fromMinutes } from './src/lib/date';
import type { LibraryHalf } from './src/lib/library';
import type { MetricKey } from './src/lib/metrics';
import {
  DISMISSED_ID,
  pendingPrompts,
  Prompt,
  promptOf,
  shouldAutoOpen,
  slotOf,
  slotSeenId,
  blockPrompts,
  triggerPrompts,
} from './src/lib/prompts';
import {
  payloadOf,
  payloadOfNotification,
  REMINDERS_SUPPORTED,
  resyncAll,
  type Payload,
} from './src/notify';
import { answerWorkout, applyCrossings, markVisitWorkout } from './src/places';
import { AccountScreen } from './src/screens/AccountScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { CalendarScreen, MonthCursor } from './src/screens/CalendarScreen';
import { DayDetail } from './src/screens/DayDetail';
import { InsightsScreen } from './src/screens/InsightsScreen';
import { MetricDetail } from './src/screens/MetricDetail';
import { PersonalDashboard } from './src/screens/PersonalDashboard';
import { ProfessionalDashboard } from './src/screens/ProfessionalDashboard';
import { PersonalHorizon } from './src/screens/PersonalHorizon';
import { ProfessionalHorizon } from './src/screens/ProfessionalHorizon';
import { QuestionsScreen, clearComposer } from './src/screens/QuestionsScreen';
import { SpeakDialScreen } from './src/screens/SpeakDialScreen';
import { SleepInsights } from './src/screens/SleepInsights';
import { TimelineScreen } from './src/screens/TimelineScreen';
import { CategoryLogScreen } from './src/screens/CategoryLogScreen';
import { TagsScreen } from './src/screens/TagsScreen';
import { TriggersScreen } from './src/screens/TriggersScreen';
import { TemplatesScreen } from './src/screens/TemplatesScreen';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { InterviewScreen } from './src/screens/InterviewScreen';
import { runDueAutomations, syncSleep } from './src/sleepSync';
import { applyPulled, actions, getState, hydrate, isEmptyJournal, subscribeStore, unloadStore } from './src/store';
import { cancelPush, pullState, resetSync, schedulePush } from './src/cloud';
import { color, TRANSITION_MS, type } from './src/theme';
import { PERSONAL_TYPES, type Domain, type EntryType, type Template } from './src/types';

type Screen =
  | 'dashboard'
  | 'personal'
  | 'professional'
  | 'sleep'
  | 'account'
  | 'calendar'
  | 'day'
  | 'metric'
  | 'timeline'
  | 'questions'
  | 'triggers'
  | 'templates'
  | 'library'
  | 'tags'
  | 'categoryLog'
  | 'dial';

/**
 * The kinds the composer can write — see `EntryComposer`.
 *
 * Everything in the journal that is words. Mood is a row of faces and sleep is
 * a pair of hours off a watch; neither has a sentence in it, so both keep the
 * paths that ask them properly.
 */
const COMPOSABLE = new Set<EntryType>(['idea', 'task', 'meeting', 'meal', 'person']);

/** How far an entering screen travels, in px. */
const TRAVEL = 56;

/**
 * The height of the viewport that is actually on screen, on web.
 *
 * Expo's HTML reset sizes html, body and #root with `height: 100%`. On a phone
 * browser that percentage resolves against the large viewport — the height the
 * page would have if the URL bar were collapsed — so while the URL bar is
 * showing, the page is taller than the part you can see. The tab bar is pinned
 * to the bottom of that page, which put it behind the URL bar or below the fold
 * entirely; and because the same reset sets `body { overflow: hidden }`, there
 * was no scrolling down to it. Hence half a tab bar, or none.
 *
 * `dvh` is the same measurement taken against the viewport as it currently
 * stands, and it follows the URL bar as it hides and returns. Web only: on
 * native the flex root already fills the window, and safe-area insets handle
 * the gesture bar.
 */
const VIEWPORT: ViewStyle | null =
  Platform.OS === 'web' ? ({ height: '100dvh' } as unknown as ViewStyle) : null;

/**
 * Pins the tab bar to the viewport itself on web, not to the app root.
 *
 * `position: absolute` anchors to the nearest positioned ancestor, which is the
 * root view — so the bar only lands on the bottom edge of the window while the
 * root is exactly as tall as the window. That held on the phone and on a
 * maximised desktop window, and came apart everywhere else: a short window, a
 * zoom level, a browser whose chrome is a different height, and the root ends
 * up taller than what you can see, taking the bar down past the fold with it.
 * With `body { overflow: hidden }` from Expo's reset there is no scrolling to
 * reach it, so it is simply half a bar.
 *
 * `fixed` measures against the viewport regardless of what any ancestor is
 * doing, which is the one thing this element actually needs. Native has no such
 * value and does not need one — the root there is the window by construction.
 */
const NAV_PIN: ViewStyle | null =
  Platform.OS === 'web' ? ({ position: 'fixed' } as unknown as ViewStyle) : null;

/** A point on the day rail: minutes past midnight, and the day it sits on. */
type CheckInAt = { at: number; date: string };

export default function App() {
  // Poppins at four weights — the design system's only face, and the weights
  // are what carries its hierarchy, so all four have to be present before
  // paint.
  //
  // A script face was loaded for the second half of the wordmark until that
  // half became a badge and a tagline set in the app's own face — see
  // `AppHeader`. One face, and a download fewer before first paint.
  // Registered under the weight-neutral names the theme uses, not under the
  // family's own — every `fontFamily` in the app comes from `font` in
  // theme.ts, so the face can be changed here and in that one object without
  // touching a screen. React Native picks a face by name rather than by
  // family + weight, so each weight has to be its own entry.
  const [fontsLoaded] = useFonts({
    Sans: Poppins_400Regular,
    SansMedium: Poppins_500Medium,
    SansSemiBold: Poppins_600SemiBold,
    SansBold: Poppins_700Bold,
  });

  const auth = useAuth();
  const account = auth.status === 'ready' ? auth.account : null;

  React.useEffect(() => {
    initAuth();
  }, []);

  const [hydrated, setHydrated] = React.useState(false);
  const [screen, setScreen] = React.useState<Screen>('dashboard');
  /**
   * Which of the four places the shell is showing.
   *
   * Timeline, because it is the one that answers "what is today". The other
   * three are each a slice of it, and opening on a slice meant the first thing
   * after unlocking was a set of numbers with no day around them.
   */
  const [tab, setTab] = React.useState<Tab>('timeline');
  /** Fixed controls step out of the way while the current tab is being read. */
  const [floatingChromeVisible, setFloatingChromeVisible] = React.useState(true);
  /** The top wordmark stays out of the way for the whole downward read. */
  const [headerVisible, setHeaderVisible] = React.useState(true);
  /**
   * How tall the header is, measured by the header itself.
   *
   * It is the one figure two parts of the shell need: how far the bar travels
   * to clear the top edge, and how far down a page has to start so the bar is
   * not standing on its first card. Both follow the status bar inset and the
   * font, so neither can be a constant — see `AppHeader`.
   */
  const [headerHeight, setHeaderHeight] = React.useState(0);
  // The hamburger's sheet: everything the four tabs do not hold.
  const [menuOpen, setMenuOpen] = React.useState(false);
  /**
   * The template being run, if one is.
   *
   * Held here rather than as a screen because an interview is a task with a
   * beginning and an end, like the check-in it sits beside: it covers whatever
   * raised it and hands that back when it is done. A template is also run from
   * more than one place, and a screen would mean each of them navigating
   * somewhere rather than simply starting it.
   */
  const [interview, setInterview] = React.useState<
    { template: Template; tagIds?: string[]; handsFree?: boolean; kind?: EntryType } | null
  >(null);
  /** The bell's sheet: what was asked and never answered. */
  const [noticesOpen, setNoticesOpen] = React.useState(false);
  /** The typed sheet for the two kinds that are not a sentence — see `SleepMoodCapture`. */
  const [intent, setIntent] = React.useState<SleepMoodIntent | null>(null);
  /**
   * The microphone, and what it is being held for.
   *
   * `{}` is the open one the capture button opens — say anything, and the
   * splitter works out what goes where. A kind and a domain mean it was opened
   * from the dial, where the user named what they were filing before they said
   * a word; the recording is then filed as that and nothing else.
   *
   * Mounted only while open, so leaving stops the recorder through the
   * component's own cleanup.
   */
  /**
   * Whether the spoken assistant has the screen.
   *
   * A flag rather than a payload: it opens on the same blank question however
   * it was reached, because "what do you need" is the whole of its state at
   * the start. See `AssistantScreen`.
   */
  const [assistant, setAssistant] = React.useState(false);
  /** How much room each live conversation has earned by what was said. */
  const [assistantDepth, setAssistantDepth] = React.useState(0);
  const [interviewDepth, setInterviewDepth] = React.useState(0);
  /** Its back arrow and its grip both end it here. */
  const closeInterview = React.useCallback(() => {
    setInterview(null);
    setInterviewDepth(0);
  }, []);
  /**
   * The composer, and what the door that opened it already knew.
   *
   * ── Why every capture lands here now ──────────────────────────────────
   * Picking a kind used to drop straight into a full-screen recorder that was
   * already listening. That is the right answer when your hands are full and
   * the wrong one the rest of the time: there was no way to write a sentence
   * without first talking, stopping, and taking the "type it instead" door out
   * of a screen you did not want.
   *
   * So the seats open this sheet — a field to type in, the microphone beside
   * it, and the day, hour, priority and labels behind four buttons. Speaking
   * is still one tap; it is no longer the only tap. The recorder that splits a
   * whole spoken day into separate entries is a different thing again, and the
   * sheet keeps a door to it — see `onSpeakAll`.
   */
  const [composing, setComposing] = React.useState<{
    kind: EntryType;
    tagIds?: string[];
    /** Words it opens holding — a transcript the recorder could not sort. */
    draft?: string;
  } | null>(null);
  const [speaking, setSpeaking] = React.useState<
    {
      type?: EntryType;
      domain?: Domain;
      at?: { date: string; time: string };
      /** Labels picked by holding a seat on the dial, filed with what is said. */
      tagIds?: string[];
    } | null
  >(null);
  /** The microphone held down: every kind of entry, on an arc around it. */
  const [dialOpen, setDialOpen] = React.useState(false);

  /**
   * What the day is still waiting on, for the dial to tone the seats it is
   * owed on.
   *
   * The same queue the check-in raises, so a seat marked owed and a question
   * raised by the app can never disagree about what is outstanding. Only
   * computed while the dial is open: it walks the day, and nothing looks at it
   * the rest of the time.
   */
  const pendingAsks = React.useMemo(
    () => (dialOpen ? pendingPrompts(getState()) : undefined),
    [dialOpen],
  );
  // The check-in's queue, frozen for the duration of the check-in; null closed.
  /**
   * The check-in on screen: its questions, and which point on the day it is
   * for. Kept as one value so the "already asking" guard covers both — a
   * target set beside the queue could be replaced while the queue it describes
   * was still up, and the answers would be marked against the wrong hour.
   */
  const [checkIn, setCheckIn] = React.useState<{
    prompts: Prompt[];
    at: CheckInAt | null;
    focusPromptId?: string;
  } | null>(null);
  /**
   * A question being previewed from the Questions screen — the check-in page
   * asking that one question and keeping nothing. See `CheckIn`'s `preview`.
   *
   * Its own value rather than a flag on `checkIn`: every way out of the real
   * one marks something — a slot seen, a day dismissed — and none of them may
   * run because somebody wanted to see how a question looks.
   */
  const [previewing, setPreviewing] = React.useState<Prompt | null>(null);
  // Which horizon the calendar, day and metric views are reading.
  const [focus, setFocus] = React.useState<Domain>('personal');
  const [focusDay, setFocusDay] = React.useState<string>(dayKey());
  /**
   * The heading whose whole record is being read — see `CategoryLogScreen`.
   *
   * Held here rather than inside the screen because the screen is mounted by
   * the route: which heading it is about is part of where you are, the same
   * way `focusDay` is for the day detail.
   */
  const [loggedCategory, setLoggedCategory] = React.useState<string | null>(null);
  const [focusMetric, setFocusMetric] = React.useState<MetricKey>('nights');
  // Lifted out of the calendar so the month survives a trip into a detail view.
  const [cursor, setCursor] = React.useState<MonthCursor>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  // A day opened from a metric list returns to that list, not to the grid —
  // and one opened from the dashboard's table returns to the dashboard.
  const [dayOrigin, setDayOrigin] = React.useState<'calendar' | 'metric' | 'dashboard'>('calendar');
  // The same rule for the two screens with more than one way in. Both used to
  // back out to a horizon unconditionally, which was right while the horizons
  // were the only doors; the dashboard's own list is a second one, and leaving
  // through it would otherwise land on a page the visit never passed through.
  const [calendarOrigin, setCalendarOrigin] = React.useState<
    'personal' | 'professional' | 'dashboard'
  >('personal');
  const [sleepOrigin, setSleepOrigin] = React.useState<'personal' | 'dashboard'>('personal');
  // Which half of the Library a door opened. Questions has one for each; the
  // menu's single door opens on your own.
  const [libraryHalf, setLibraryHalf] = React.useState<LibraryHalf>('private');

  // Whether this session is allowed to write to the cloud. A pull that failed
  // leaves this false, so a journal that is empty only because the download did
  // not happen can never be mirrored up as a set of deletions.
  const [mayPush, setMayPush] = React.useState(false);

  // The journal is namespaced per account, so a sign-in swaps the data set.
  React.useEffect(() => {
    if (!account) {
      cancelPush();
      resetSync();
      unloadStore();
      // The half-written question goes with the journal it was being written
      // into: it is unsynced scratch, and it must not be waiting in the form
      // when the next account signs in.
      clearComposer();
      setMayPush(false);
      setHydrated(false);
      setScreen('dashboard');
      setIntent(null);
      setSpeaking(null);
      setNoticesOpen(false);
      setCheckIn(null);
      return;
    }

    // A sign-out landing mid-flight must not apply the previous account's
    // download over the next one's journal.
    let live = true;
    setMayPush(false);
    setHydrated(false);

    void (async () => {
      await hydrate(account.id);
      if (!live) return;

      if (account.isLocal) {
        // Local-only mode opted out of accounts; there is nowhere to sync to.
        setMayPush(false);
      } else {
        // The cloud may replace the device's journal in exactly one case: when
        // the device has none. See the note at the top of cloud.ts.
        if (isEmptyJournal()) {
          const result = await pullState();
          if (!live) return;
          if (result.ok && result.state) applyPulled(result.state);
          setMayPush(result.ok);
        } else {
          setMayPush(true);
        }
      }

      if (!live) return;
      setHydrated(true);
      // A reinstall, or a grant that came later, leaves the journal describing
      // follow-ups that nothing is scheduled for. After the pull, so a freshly
      // downloaded journal arms its reminders too.
      void resyncAll(getState());
      // Doorways the OS reported while nothing was running. Before the sleep
      // pull only because it is instant: it reads a queue and writes what it
      // finds, where the sleep sync talks to Health Connect.
      void applyCrossings(getState());
      // Ahead of the check-in below, which stops asking how you slept the
      // moment the night it would ask about is already filed.
      void syncSleep();
      // And again on its own, because `syncSleep` returns early on a phone
      // with no Health Connect or with the reading switched off — and a rule
      // about arriving somewhere, or about a routine's blocks, has nothing to
      // do with the watch and must still run there. Idempotent: anything the
      // sync already fired is marked, and this finds nothing left to do.
      runDueAutomations();
    })();

    return () => {
      live = false;
    };
  }, [account?.id]);

  // Mirror every write up, once the journal is settled and cleared to push.
  React.useEffect(() => {
    if (!hydrated || !mayPush) return;
    // Once on arrival: this is what carries a journal that predates syncing —
    // or one just built offline — up to an account that has never seen it.
    schedulePush(getState(), 0);
    const stop = subscribeStore(() => schedulePush(getState()));
    return () => {
      stop();
    };
  }, [hydrated, mayPush, account?.id]);

  /**
   * Raises the check-in. `force` is for the two ways in that are a request
   * rather than a guess — the dashboard's own button and a tapped reminder —
   * and asks whatever is still open even if this slot has been seen today.
   *
   * The open queue is read inside the updater rather than from the closure, so
   * this callback keeps one identity for the life of the app. It is a
   * dependency of the launch effect below, and an identity that changed on
   * close would re-arm that effect's timer, reopening the check-in that had
   * just been dismissed, on a loop.
   */
  const openCheckIn = React.useCallback(
    (
      force = false,
      triggerId?: string,
      target?: CheckInAt,
      slotId?: string,
      focusPromptId?: string,
    ) => {
    // Which check-in is on screen, so closing it marks that one rather than
    // whichever slot the clock happens to be in by the time Done is tapped.
    // Answering the afternoon's questions at nine in the evening used to write
    // the evening's marker: the point you answered stayed red for good, and a
    // point you had not reached went green.
    setCheckIn((current) => {
      const state = getState();
      const now = target
        ? new Date(`${target.date}T${fromMinutes(target.at)}:00`)
        : new Date();
      const raised = triggerId
        ? triggerPrompts(state, triggerId)
        : slotId
          ? blockPrompts(state, slotId)
          : [];
      const queue = [
        ...raised,
        ...pendingPrompts(state, now, focusPromptId).filter(
          (prompt) => !raised.some((item) => item.id === prompt.id),
        ),
      ];
      const routeRequested = !!(triggerId || slotId || target || focusPromptId);
      const routedPromptId = focusPromptId ?? (routeRequested ? queue[0]?.id : undefined);
      const focused = queue.find((prompt) => prompt.id === routedPromptId);
      const ordered = focused
        ? [focused, ...queue.filter((prompt) => prompt.id !== focused.id)]
        : queue;

      // Keep existing drafts, but bring the tapped inbox item to the front.
      if (current && routeRequested) {
        return {
          ...current,
          prompts: [
            ...ordered,
            ...current.prompts.filter((prompt) => !ordered.some((item) => item.id === prompt.id)),
          ],
          at: target ?? current.at,
          focusPromptId: routedPromptId,
        };
      }
      // Already asking. Handing the sheet a fresh queue mid-check-in would move
      // the question out from under the answer being typed.
      if (current) return current;
      if (!force && !shouldAutoOpen(state)) return null;
      return queue.length
        ? { prompts: ordered, at: target ?? null, focusPromptId: routedPromptId }
        : null;
      });
    },
    [],
  );

  /**
   * Closes the check-in and records how far the refusal reaches.
   *
   * Always: the marker that makes this the last check-in of the slot, plus
   * every follow-up that was on the page — a name already asked about and
   * walked past is done for today, so the later slots ask about the ones still
   * queued behind it instead. Tomorrow it is still open, and asks again.
   *
   * `'today'` adds the dismissal marker, which is Not now's whole point: the
   * app was told no, and no more check-ins open by themselves until tomorrow.
   */
  const closeCheckIn = React.useCallback(
    (reach: 'slot' | 'today') => {
      const followUps = (checkIn?.prompts ?? []).filter((p) => p.personId).map((p) => p.id);
      const dismissal = reach === 'today' ? [DISMISSED_ID] : [];
      // The check-in that was open, not the one the clock is in — and against
      // its own day, so filling in yesterday marks yesterday.
      const at = checkIn?.at ?? null;
      const when = at ? new Date(`${at.date}T${fromMinutes(at.at)}:00`) : new Date();
      actions.markAnsweredOn(
        at ? at.date : dayKey(),
        slotSeenId(slotOf(when)),
        ...followUps,
        ...dismissal,
      );
      setCheckIn(null);
    },
    [checkIn],
  );

  // The whole feature, off. Nothing is deleted and nothing is lost: the
  // questions are still on the dashboard button, which is what the toast says.
  const stopAsking = React.useCallback(() => {
    actions.setAutoCheckIn(false);
    setCheckIn(null);
    toast('Check-ins off. Turn them back on in Account.');
  }, []);

  // On open the app no longer asks anything: it says what is waiting, in a bar
  // above the tab bar, and leaves the first move to you — see `CheckInNudge`.
  // Opening the journal and being handed a form before you can read it is what
  // made the questions feel like a debt collector rather than a check-in. The
  // sheet still opens the moment it is asked for: a tapped notification, a
  // trigger going off, the check-in button, a point on the day rail.

  // 0 = dashboard fully exposed, 1 = detail screen seated.
  const anim = React.useRef(new Animated.Value(0)).current;
  // Travel direction: +1 rises up (Personal), −1 descends (Professional).
  const [direction, setDirection] = React.useState(1);

  const go = React.useCallback(
    (next: Screen) => {
      if (next === screen) return;

      if (next === 'dashboard') {
        Animated.timing(anim, {
          toValue: 0,
          duration: TRANSITION_MS,
          easing: Easing.bezier(0.16, 1, 0.3, 1),
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setScreen('dashboard');
        });
        return;
      }

      if (screen === 'dashboard') {
        setDirection(next === 'professional' ? -1 : 1);
        setScreen(next);
        anim.setValue(0);
        Animated.timing(anim, {
          toValue: 1,
          duration: TRANSITION_MS,
          easing: Easing.bezier(0.16, 1, 0.3, 1),
          useNativeDriver: true,
        }).start();
        return;
      }

      // Lateral move between two detail screens (Personal ⇄ Sleep Insights).
      setScreen(next);
    },
    [anim, screen],
  );

  // One way in for the two lists of them: the hamburger sheet, and the same
  // rows printed at the foot of the Personal dashboard.
  const openDestination = React.useCallback(
    (destination: MoreDestination) => {
      setMenuOpen(false);
      if (destination === 'calendar') {
        setFocus('personal');
        setCalendarOrigin('dashboard');
      }
      if (destination === 'sleep') setSleepOrigin('dashboard');
      if (destination === 'library') setLibraryHalf('private');
      go(destination);
    },
    [go],
  );

  // Android hardware back mirrors the on-screen hierarchy: sheet, then screen.
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // The topmost layer, and the one holding the speaker.
      if (interview) {
        setInterview(null);
        return true;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return true;
      }
      if (noticesOpen) {
        setNoticesOpen(false);
        return true;
      }
      // Above the capture sheet: the dial is what opens that sheet, so back
      // out of the dial first or the button that raised it stays armed.
      if (dialOpen) {
        setDialOpen(false);
        return true;
      }
      if (intent) {
        setIntent(null);
        return true;
      }
      if (speaking) {
        setSpeaking(null);
        return true;
      }
      // Drawn over the real check-in, should both be up, so it goes first.
      if (previewing) {
        setPreviewing(null);
        return true;
      }
      if (checkIn) {
        // Backing out of a question is refusing it, same as Not now.
        closeCheckIn('today');
        return true;
      }
      if (screen === 'day') {
        go(dayOrigin);
        return true;
      }
      if (screen === 'metric') {
        go('calendar');
        return true;
      }
      if (screen === 'calendar') {
        go(calendarOrigin);
        return true;
      }
      if (screen === 'sleep') {
        go(sleepOrigin);
        return true;
      }
      if (screen !== 'dashboard') {
        go('dashboard');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [
    calendarOrigin,
    checkIn,
    closeCheckIn,
    dayOrigin,
    dialOpen,
    focus,
    go,
    intent,
    interview,
    menuOpen,
    noticesOpen,
    previewing,
    screen,
    sleepOrigin,
    speaking,
  ]);

  // Coming back to the app is a moment to catch up on what the watch recorded
  // while it was away — and nothing more. It used to raise the check-in too,
  // which meant a minute in another app and back cost you a sheet of
  // questions; the bar above the tab bar carries that news now instead.
  React.useEffect(() => {
    if (!hydrated) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void syncSleep();
      // The second of the two passes a rule gets. A rule held back until its
      // own hour fires at the first look after that hour, which on a phone
      // that is picked up all evening is the hour itself — see `runAutomations`.
      runDueAutomations();
    });
    return () => sub.remove();
  }, [hydrated]);

  /**
   * A trigger that fires while the app is open raises its questions here.
   *
   * Tapping the notification already did this; nothing did it when the app was
   * the thing you were already looking at. So the one moment the user is
   * demonstrably holding the phone was the one where a trigger only laid a
   * banner over the screen — and the banner is gone in four seconds, taking
   * the question with it until the notification drawer is opened.
   *
   * Only the two kinds that carry questions. A break nudge is a nudge, and a
   * follow-up resolves in its own row; neither should take the screen. The
   * same two guards the app's own check-in uses apply — nothing interrupts a
   * capture that is being typed or a recording that is still running.
   */
  React.useEffect(() => {
    if (!REMINDERS_SUPPORTED || !hydrated) return;
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      const payload = payloadOfNotification(notification);
      if (!payload) return;
      // A block only interrupts when it has something to ask. One that is
      // just a nudge stays a nudge — that is what a block was before it could
      // carry questions, and a routine of them should not start opening pages.
      const fromBlock =
        payload.kind === 'break' && payload.phase === 'start' ? payload.slotId : undefined;
      if (fromBlock && blockPrompts(getState(), fromBlock).length === 0) return;
      if (payload.kind !== 'trigger' && payload.kind !== 'ask' && !fromBlock) return;
      // Nothing interrupts a capture being typed, a recording that is still
      // running, or a conversation that is mid-sentence.
      if (intent || speaking || assistant) return;
      openCheckIn(
        true,
        payload.kind === 'trigger' ? payload.triggerId : undefined,
        undefined,
        fromBlock,
      );
    });
    return () => sub.remove();
  }, [assistant, hydrated, intent, openCheckIn, speaking]);

  /** Where a tapped reminder lands. */
  const answerTapped = React.useCallback(
    (payload: Payload) => {
      // A block with no questions on it is still just a nudge, and tapping it
      // should land on the journal rather than open a page of questions. One
      // that does carry questions is a moment like any other, and asks them.
      if (payload.kind === 'break') {
        const asks = payload.phase === 'start' ? blockPrompts(getState(), payload.slotId) : [];
        go('dashboard');
        if (asks.length > 0) {
          setIntent(null);
          setSpeaking(null);
          openCheckIn(true, undefined, undefined, payload.slotId);
        }
        return;
      }
      // A stay timer is a nudge about the clock and carries no questions.
      // Tapping it lands on the journal rather than opening a check-in that
      // would have to invent something to ask.
      if (payload.kind === 'stay') {
        go('dashboard');
        return;
      }
      setIntent(null);
      setSpeaking(null);
      go('dashboard');
      openCheckIn(true, payload.kind === 'trigger' ? payload.triggerId : undefined);
    },
    [go, openCheckIn],
  );

  // A reminder tapped while the app is already running.
  React.useEffect(() => {
    if (!REMINDERS_SUPPORTED || !hydrated) return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      // "Record this place?" answers itself from the notification — see
      // `considerFix`. Both buttons are terminal: Yes saves the place and No
      // is already remembered as a refusal, so neither opens the app, and
      // neither should fall through to the check-in below.
      const raw = response.notification.request.content.data as
        | {
            kind?: string;
            latitude?: number;
            longitude?: number;
            name?: string;
            placeId?: string;
          }
        | undefined;
      // "Working out here?" answers itself from the tray — see `answerWorkout`.
      // Both buttons are terminal, like the pair below: an answer that costs a
      // cold start is an answer that stops being given. The bar in the app
      // picks up whatever was said on its next tick.
      if (raw?.kind === 'workout-ask' && typeof raw.placeId === 'string') {
        const yes = response.actionIdentifier === 'yes';
        const said = yes || response.actionIdentifier === 'no';
        if (said) {
          const placeId = raw.placeId;
          void (async () => {
            await answerWorkout(placeId, yes);
            if (!yes) return;
            await applyCrossings(getState());
            markVisitWorkout(getState(), placeId);
          })();
          return;
        }
        // Tapped rather than answered: the app opens, and the bar asks again
        // there — which is the whole reason the bar exists.
        go('dashboard');
        return;
      }

      // "How was it" is a scale and a sentence, so it opens the app and the
      // bar raises the sheet. Nothing to do here but land on the journal.
      if (raw?.kind === 'workout-review') {
        go('dashboard');
        return;
      }

      if (raw?.kind === 'discover') {
        if (
          response.actionIdentifier === 'yes' &&
          typeof raw.latitude === 'number' &&
          typeof raw.longitude === 'number'
        ) {
          const named = raw.name?.trim() || 'New place';
          actions.addPlace(named, raw.name ?? '', raw.latitude, raw.longitude, 150, 'other');
          toast(`${named} saved. Give it a trigger in Triggers.`);
        }
        return;
      }

      const payload = payloadOf(response);
      if (payload) answerTapped(payload);
    });
    return () => sub.remove();
  }, [answerTapped, hydrated]);

  /**
   * And the tap that started it, which is most of them.
   *
   * `addNotificationResponseReceivedListener` is an ordinary subscription: it
   * hears taps from the moment it is registered and knows nothing about the one
   * that happened before that. Launching the app *is* before that — the OS
   * delivers the response while React is still starting, and this listener is
   * further held back until the journal has finished loading off disk. So the
   * common case, tapping a reminder hours later on a phone where the app is not
   * already running, did exactly nothing: the app opened on the dashboard and
   * the question that was asked went unmentioned.
   *
   * The platform keeps that response for exactly this, and it is cleared once
   * read — it survives for the life of the process otherwise, and this effect
   * re-runs whenever the callback above is rebuilt, which would reopen the
   * check-in every time.
   */
  React.useEffect(() => {
    if (!REMINDERS_SUPPORTED || !hydrated) return;
    let launched: Notifications.NotificationResponse | null = null;
    try {
      launched = Notifications.getLastNotificationResponse();
    } catch {
      // Not available on this platform; the listener above is all there is.
      return;
    }
    if (!launched) return;
    const payload = payloadOf(launched);
    // Cleared whether or not it was one of ours, so a notification from
    // somewhere else is not re-examined on every pass either.
    try {
      Notifications.clearLastNotificationResponse();
    } catch {
      /* nothing to clear is not a failure */
    }
    if (payload) answerTapped(payload);
  }, [answerTapped, hydrated]);

  if (!fontsLoaded || auth.status === 'loading') return null;

  if (auth.status === 'signedOut' || !account) {
    return (
      <SafeAreaProvider>
        <AuthScreen />
        <StatusBar style="dark" />
      </SafeAreaProvider>
    );
  }

  const showOverlay = screen !== 'dashboard';
  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [TRAVEL * direction, 0],
  });

  return (
    <SafeAreaProvider>
      <FloatingChromeProvider
        onVisibilityChange={setFloatingChromeVisible}
        onHeaderVisibilityChange={setHeaderVisible}
        headerInset={headerHeight}
      >
      <View style={[styles.root, VIEWPORT]}>
        {/* Neither bar stacks with the screen: both are pinned over it.

            The tab bar is pinned to the bottom of the viewport rather than
            being the last child of a flex column, because as a flex sibling its
            position depended on the scroller above it yielding space — and
            when that failed the bar was pushed off a page whose body cannot
            scroll, so it was unreachable rather than merely low. Pinned, it is
            visible whatever the screen above it does. Screens clear it with
            bottom padding.

            The header is pinned for a different reason — so that it can leave
            on a downward read without dragging the page with it — and is
            rendered after the screen so it paints over what scrolls beneath.
            Screens clear it with `headerInset`. */}
        <View style={styles.shell}>
          {!hydrated ? (
            <View style={styles.loading}>
              <Text style={styles.loadingText}>Opening the journal…</Text>
            </View>
          ) : tab === 'personal' ? (
            <View style={styles.body}>
              <PersonalDashboard
                onCheckIn={() => openCheckIn(true)}
                onOpenAccount={() => go('account')}
                onOpen={openDestination}
              />
            </View>
          ) : tab === 'timeline' ? (
            <View style={styles.body}>
              {/* No back chevron: as a tab this is somewhere you are, not
                  somewhere you were sent. */}
              <TimelineScreen
                onCheckIn={(target, focus) => openCheckIn(true, undefined, target, undefined, focus)}
                onManageRoutines={() => go('triggers')}
                onSpeak={(question, at) =>
                  setSpeaking({
                    type: question.type,
                    domain: PERSONAL_TYPES.includes(question.type)
                      ? 'personal'
                      : 'professional',
                    at,
                  })
                }
              />
            </View>
          ) : tab === 'insights' ? (
            <View style={styles.body}>
              <InsightsScreen />
            </View>
          ) : (
            <View style={styles.body}>
              <ProfessionalDashboard onOpenAccount={() => go('account')} />
            </View>
          )}

          <FloatingChrome visible={headerVisible} travel={-headerHeight}>
            <AppHeader
              onMenu={() => setMenuOpen(true)}
              onAccount={() => go('account')}
              onHeight={setHeaderHeight}
            />
          </FloatingChrome>
        </View>

        {/* The gym's own two questions, on the same terms as the bar below:
            offered above the tab bar, never taking the screen. It hides for
            the same things, and only one of the two bars is ever up — the
            workout one wins, because it is about the hour you are standing in
            rather than the day's questions. */}
        <FloatingChrome visible={floatingChromeVisible}>
          {hydrated && (
            <WorkoutNudge
              hidden={
                !!checkIn ||
                !!intent ||
                !!speaking ||
                assistant ||
                dialOpen ||
                menuOpen ||
                noticesOpen ||
                showOverlay
              }
            />
          )}

          {/* What the app would once have opened by itself, offered instead. */}
          {hydrated && (
            <CheckInNudge
              onAnswer={() => openCheckIn(true)}
              /* Not over a sheet, a capture, or a screen pushed on top: it
                 belongs to the four tabs, which is where you are when you are
                 deciding what to do next. */
              hidden={
                !!checkIn ||
                !!intent ||
                !!speaking ||
                assistant ||
                dialOpen ||
                menuOpen ||
                noticesOpen ||
                showOverlay
              }
            />
          )}
        </FloatingChrome>

        <FloatingChrome visible={floatingChromeVisible}>
          <BottomNav
            active={tab}
            onChange={(next) => {
              setTab(next);
              setFloatingChromeVisible(true);
            }}
            onVoice={() => setNoticesOpen(true)}
            onFlows={() => setDialOpen(true)}
            style={[styles.nav, NAV_PIN]}
          />
        </FloatingChrome>

        {menuOpen && (
          <MoreMenu onClose={() => setMenuOpen(false)} onSelect={openDestination} />
        )}

        {/* The one sheet that hands off to another: every row here is a way
            back into a check-in, so it closes itself before raising one. */}
        {noticesOpen && (
          <NotificationsSheet
            onClose={() => setNoticesOpen(false)}
            onOpenCheckIn={(item) =>
              openCheckIn(true, item.triggerId, item.target, undefined, item.focusPromptId)
            }
          />
        )}

        {/* The floating microphone has gone into the bar.

            It sat over the bottom right on every screen and the bell sat in
            the top right, which put the two things you open this app to do at
            opposite corners — and the bar below it was spending a seat on a
            Health tab that belonged inside Personal. One seat now opens both.
            Its two gestures survive as the seat's own: pressed, the seat
            answers the badge it is wearing; held, it opens this dial, which is
            where the long press always went. See `BottomNav`. */}

        <CaptureDial
          open={dialOpen}
          pending={pendingAsks}
          onClose={() => setDialOpen(false)}
          /* Custom opens typed capture with categories and tags first. */
          onCustom={() => {
            setDialOpen(false);
            setComposing({ kind: 'idea' });
          }}
          /* Straight to the microphone, not to a form.
             Holding the button is already reaching for speech; landing on an
             empty text field asked the user to start again in another mode,
             with a keyboard, having just told the app exactly what they
             wanted. The kind travels with the recording instead. */
          /* A seat held rather than tapped arrives with labels on it — the
             kind and the filing both settled before a word is said. */
          onPick={(type, domain, tagIds) => {
            setDialOpen(false);
            // The kinds that are words open the composer; mood and sleep are a
            // row of faces and a pair of hours, which no text field can hold,
            // so those keep the microphone they always had.
            if (COMPOSABLE.has(type)) setComposing({ kind: type, tagIds });
            else setSpeaking({ type, domain, tagIds });
          }}
          /* A seat with a template behind it asks instead of recording — the
             same interview the Templates screen runs, started from the dial so
             the questions you wrote are reachable without going and finding
             them. What the seat files under travels in with it. */
          onInterview={(template, tagIds, kind) => {
            setDialOpen(false);
            // The seat's own labels where it has them, the template's where it
            // has none. A seat was given its filing deliberately and for this
            // seat, so it is the more specific of the two answers; a seat with
            // nothing on it is not a decision to file nowhere.
            //
            // Hands-free, because of how it was reached: the dial is opened by
            // holding the microphone down, which is what somebody does when
            // they are walking, driving or cooking. Answering that with a text
            // field would be asking them to put the thing down and read.
            setInterview({
              template,
              tagIds: tagIds?.length ? tagIds : template.tagIds,
              handsFree: true,
              // A Meal seat files a meal, whatever its template is filed under.
              kind,
            });
          }}
          /* Which kinds the ring offers, changed from the ring. The screen
             behind this has always existed and nothing led to it, so the three
             words under the thumb read as the app's choice rather than one
             the reader had already been given. */
          /* The one door on this dial that goes the other way: every seat
             records something at the journal, and this talks to it. */
          onAssistant={() => {
            setDialOpen(false);
            setAssistant(true);
          }}
          onEdit={() => {
            setDialOpen(false);
            go('dial');
          }}
        />

        {showOverlay && (
          <Animated.View style={[styles.overlay, { opacity: anim, transform: [{ translateY }] }]}>
            {screen === 'personal' && (
              <PersonalHorizon
                onBack={() => go('dashboard')}
                onOpenSleep={() => {
                  setSleepOrigin('personal');
                  go('sleep');
                }}
                onLogSleep={() => setIntent({ type: 'sleep' })}
                onOpenCalendar={() => {
                  setFocus('personal');
                  setCalendarOrigin('personal');
                  go('calendar');
                }}
              />
            )}
            {screen === 'professional' && (
              <ProfessionalHorizon
                onBack={() => go('dashboard')}
                onOpenCalendar={() => {
                  setFocus('professional');
                  setCalendarOrigin('professional');
                  go('calendar');
                }}
              />
            )}
            {screen === 'sleep' && <SleepInsights onBack={() => go(sleepOrigin)} />}
            {screen === 'calendar' && (
              <CalendarScreen
                domain={focus}
                cursor={cursor}
                onCursorChange={setCursor}
                onBack={() => go(calendarOrigin)}
                onOpenDay={(date) => {
                  setFocusDay(date);
                  setDayOrigin('calendar');
                  go('day');
                }}
                onOpenMetric={(metric) => {
                  setFocusMetric(metric);
                  go('metric');
                }}
              />
            )}
            {screen === 'metric' && (
              <MetricDetail
                domain={focus}
                metric={focusMetric}
                year={cursor.year}
                month={cursor.month}
                onBack={() => go('calendar')}
                onOpenDay={(date) => {
                  setFocusDay(date);
                  setDayOrigin('metric');
                  go('day');
                }}
              />
            )}
            {screen === 'day' && (
              <DayDetail domain={focus} date={focusDay} onBack={() => go(dayOrigin)} />
            )}
            {screen === 'timeline' && (
              <TimelineScreen
                onBack={() => go('dashboard')}
                onCheckIn={(target, focus) => openCheckIn(true, undefined, target, undefined, focus)}
                onManageRoutines={() => go('triggers')}
                onOpenCategory={(categoryId) => {
                  setLoggedCategory(categoryId);
                  go('categoryLog');
                }}
                onSpeak={(question, at) =>
                  setSpeaking({
                    type: question.type,
                    domain: PERSONAL_TYPES.includes(question.type)
                      ? 'personal'
                      : 'professional',
                    at,
                  })
                }
              />
            )}
            {screen === 'questions' && (
              <QuestionsScreen
                onBack={() => go('dashboard')}
                onOpenTriggers={() => go('triggers')}
                onOpenTags={() => go('tags')}
                onOpenLibrary={(half) => {
                  setLibraryHalf(half);
                  go('library');
                }}
                onPreview={(ask) => setPreviewing(promptOf(getState(), ask))}
              />
            )}
            {/* Your questions, templates and routines, and what everyone has
                shared — see `LibraryScreen`. Back returns to Questions, which
                is where the ways in are. */}
            {screen === 'library' && (
              <LibraryScreen account={account} half={libraryHalf} onBack={() => go('questions')} />
            )}
            {screen === 'triggers' && (
              <TriggersScreen onBack={() => go('dashboard')} />
            )}
            {/* Where a tag or a heading is made, renamed and deleted — and now
                the only such place. Everywhere else picks from what is here:
                a screen you went to in order to answer a question is a screen
                where renaming the filing is a slip, not a plan. */}
            {screen === 'tags' && <TagsScreen onBack={() => go('dashboard')} />}
            {/* One heading read back over time, which the Timeline cannot do:
                its whole shape is a single day. Back goes to the Timeline
                rather than the dashboard, because that is where it opened
                from and the filter there is still set to this heading. */}
            {screen === 'categoryLog' && loggedCategory && (
              <CategoryLogScreen
                categoryId={loggedCategory}
                onBack={() => go('timeline')}
              />
            )}
            {screen === 'templates' && (
              <TemplatesScreen
                onBack={() => go('dashboard')}
                /* Run from its own screen, so what it files under is the
                   template's own — see `Template.tagIds`. */
                onRun={(template) => setInterview({ template, tagIds: template.tagIds })}
              />
            )}
            {screen === 'dial' && (
              <SpeakDialScreen
                onBack={() => go('dashboard')}
                onOpenTriggers={() => go('triggers')}
                onOpenQuestions={() => go('questions')}
                onOpenAssistant={() => setAssistant(true)}
              />
            )}
            {screen === 'account' && (
              <AccountScreen account={account} onBack={() => go('dashboard')} />
            )}
          </Animated.View>
        )}

        {/* Over everything, because it is talking. An interview holds the
            microphone and the speaker for as long as it runs, and a sheet
            opening across it would leave a voice asking questions of a screen
            nobody is looking at. */}
        {/* The assistant, over everything, for the reason the interview below
            it is: it holds the microphone and the speaker for as long as it
            runs, and anything opening across it would leave a voice talking to
            a screen nobody is looking at. Above the interview because it can
            start one and never the other way round. */}
        {assistant && (
          <ConversationSheet depth={assistantDepth}>
            <AssistantScreen
              onConversationDepthChange={setAssistantDepth}
              onDone={() => {
                setAssistant(false);
                setAssistantDepth(0);
              }}
              /* The flows somebody already wrote, offered where the talking
                 happens. Run with the template's own filing, exactly as the
                 Templates screen runs it — see `Template.tagIds`.

                 This closes on the way: the interview holds the microphone and
                 the speaker for as long as it lasts, and the assistant sits
                 above it, so leaving it open would put a screen nobody can see
                 over a voice asking questions. */
              onRunTemplate={(template) => {
                setAssistant(false);
                setAssistantDepth(0);
                setInterviewDepth(0);
                setInterview({ template, tagIds: template.tagIds });
              }}
            />
          </ConversationSheet>
        )}

        {/* Pulled down by the grip it closes the same way its back arrow
            does: an interview left early has nothing to warn about, since
            its own way out files what was said. */}
        {interview && (
          <ConversationSheet depth={interviewDepth} onClose={closeInterview}>
            <InterviewScreen
              template={interview.template}
              tagIds={interview.tagIds}
              kind={interview.kind}
              handsFree={interview.handsFree}
              onConversationDepthChange={setInterviewDepth}
              onDone={closeInterview}
            />
          </ConversationSheet>
        )}

        {/* Above the horizons, below the capture sheet: a question can send you
            into Universal Capture, never the other way round. */}
        {checkIn && (
          <CheckIn
            prompts={checkIn.prompts}
            focusPromptId={checkIn.focusPromptId}
            onDone={() => closeCheckIn('slot')}
            onDismiss={() => closeCheckIn('today')}
            onStopAsking={stopAsking}
          />
        )}

        {/* The same page, asking one question and keeping nothing. */}
        {previewing && (
          <CheckIn
            preview
            prompts={[previewing]}
            onDone={() => setPreviewing(null)}
            onDismiss={() => setPreviewing(null)}
          />
        )}

        {/* The typed composer. Over the horizons and under the voice sheet,
            like every other thing that writes an entry — and where a
            transcript lands when the recorder cannot sort it. */}
        {composing && (
          <EntryComposer
            kind={composing.kind}
            seed={{ tagIds: composing.tagIds, body: composing.draft }}
            onClose={() => setComposing(null)}
            /* The recorder that splits a whole spoken day into separate
               entries, which is a different thing from dictating one field. */
            onSpeakAll={() => {
              setComposing(null);
              setSpeaking({});
            }}
          />
        )}

        {speaking && (
          <VoiceEntry
            intent={
              speaking.type && speaking.domain
                ? {
                    type: speaking.type,
                    domain: speaking.domain,
                    at: speaking.at,
                    tagIds: speaking.tagIds,
                  }
                : undefined
            }
            onClose={() => setSpeaking(null)}
            onType={(draft) => {
              const held = speaking;
              setSpeaking(null);
              // The words survive the fall back to typing, and so do the kind
              // and the labels: a transcript that could not be sorted still
              // knows what it was spoken as. Words go to the one composer for
              // words; only a night or a mood goes anywhere else.
              if (held.type === 'sleep' || held.type === 'emotion') {
                setIntent({ type: held.type, draft });
              } else {
                setComposing({ kind: held.type ?? 'idea', tagIds: held.tagIds, draft });
              }
            }}
          />
        )}

        <SleepMoodCapture intent={intent} onClose={() => setIntent(null)} />
        <ToastHost />
        {/* Dark icons always. The header paints the inset above it and is
            white now, and so is the page that arrives under the clock when the
            header leaves on a downward read — there is no longer a black bar
            for light icons to stand on. */}
        <StatusBar style="dark" />
      </View>
      </FloatingChromeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  shell: { flex: 1, minHeight: 0 },
  nav: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  // See the shell comment above: minHeight 0 is load-bearing, not tidiness.
  body: { flex: 1, minHeight: 0 },
  loading: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  loadingText: { ...type.bodyMuted },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.surface,
  },
});
