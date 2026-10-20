import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Account } from '../auth';
import { ActionPill } from '../components/ActionPill';
import { AfterFiling } from '../components/AfterFiling';
import { BottomSheet } from '../components/BottomSheet';
import { EntryFiling } from '../components/EntryFiling';
import { FilingFilter } from '../components/FilingFilter';
import { FilterRail } from '../components/FilterRail';
import { PillRow } from '../components/PillRow';
import { PlusGlyph } from '../components/PlusGlyph';
import { Card, EmptyState, SectionLabel } from '../components/primitives';
import { ScreenHeader } from '../components/ScreenHeader';
import { TagWord } from '../components/TagWord';
import { toast } from '../components/Toast';
import { Pill } from '../components/ui';
import { VoiceField } from '../components/VoiceField';
import { LibraryLink } from '../components/LibraryLink';
import { LibraryPreview } from '../components/LibraryPreview';
import {
  loadLibrary,
  loadLibraryItem,
  loadPublicName,
  publish,
  sharedKey,
  withdraw,
  type LibraryItem,
} from '../library';
import { isFiled } from '../lib/filing';
import {
  adoptShared,
  asTag,
  filedAs,
  filedUnder,
  LIBRARY_KINDS,
  matchFiling,
  missingWords,
  railsOf,
  SCOPE_OF,
  shareable,
  takeTheirFiling,
  type LibraryHalf,
  type LibraryKind,
  type Outgoing,
  type SharedFiling,
} from '../lib/library';
import { getState, useStore } from '../store';
import { sampleLibrary } from '../lib/sampleLibrary';
import { color, font, hairline, nav, radius, space, type } from '../theme';

const KIND_HEADING: Record<LibraryKind, string> = {
  question: 'Questions',
  template: 'Templates',
  routine: 'Routines',
};

/** One of your things, as the private half lists it. */
type PrivateRow = { kind: LibraryKind; id: string; title: string; line: string; filing: SharedFiling };

/**
 * Your questions, templates and routines, and everyone's.
 *
 * Two halves, one list each, both narrowed by category and tag the way
 * Questions is. Private is your journal's own things — nobody else sees them
 * — with a Share on each that puts its wording, its shape and the words it is
 * filed under on the public shelf under a name you choose. Public is that
 * shelf: what every account has shared, each with the name of whoever shared
 * it and a ＋ that copies it into your journal as a thing of your own, filed
 * where you choose.
 *
 * The rails are read off what is on the half, not off your vocabulary: the
 * public half is filed in other people's words. See `railsOf`.
 *
 * Everyone can read the shelf; sharing needs a real account. Both are held by the database (see
 * `supabase/schema.sql`); this screen only says so before anyone tries.
 */
export function LibraryScreen({
  account,
  half = 'private',
  onBack,
  publicOnly = false,
  initialItemId,
  onUse,
}: {
  account: Account | null;
  /** The half it opens on — Questions has a door for each. */
  half?: LibraryHalf;
  onBack: () => void;
  publicOnly?: boolean;
  initialItemId?: string;
  /** Public visitors enter their own hydrated journal before copying anything. */
  onUse?: (itemId: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const state = useStore();
  const [tab, setTab] = React.useState<LibraryHalf>(publicOnly ? 'public' : half);
  const [category, setCategory] = React.useState('all');
  const [tag, setTag] = React.useState('all');

  /** A half is narrowed by its own words, so the chips lit on one mean nothing on the other. */
  const switchTo = (next: LibraryHalf) => {
    setTab(next);
    setCategory('all');
    setTag('all');
  };

  const online = !!account && !account.isLocal;
  const canShare = online && !account.isGuest;

  const [shelf, setShelf] = React.useState<LibraryItem[] | null>(sampleLibrary);
  const [shelfError, setShelfError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [publicName, setPublicName] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<LibraryItem | null>(null);
  const [itemError, setItemError] = React.useState<string | null>(null);
  const [itemLoading, setItemLoading] = React.useState(false);
  const [itemAttempt, retryItem] = React.useReducer((n: number) => n + 1, 0);

  React.useEffect(() => {
    if (!initialItemId) return;
    let live = true;
    setItemLoading(true);
    setItemError(null);
    void loadLibraryItem(initialItemId).then((item) => {
      if (!live) return;
      setItemLoading(false);
      if ('error' in item) setItemError(item.error);
      else setPreview(item);
    });
    return () => { live = false; };
  }, [initialItemId, itemAttempt]);

  const refresh = React.useCallback(async () => {
    setLoading(true);
    const got = await loadLibrary();
    setLoading(false);
    if ('error' in got) {
      setShelfError(got.error);
      return;
    }
    setShelfError(null);
    setShelf(got);
  }, []);

  React.useEffect(() => {
    void refresh();
    if (account && canShare) void loadPublicName(account.id).then(setPublicName);
  }, [refresh, account, canShare]);

  /** Your things already on the shelf, so a row can say Shared rather than Share. */
  const mineOnShelf = React.useMemo(() => {
    const map = new Map<string, LibraryItem>();
    for (const item of shelf ?? []) {
      if (item.authorId === account?.id) map.set(sharedKey(item.kind, item.sourceId), item);
    }
    return map;
  }, [shelf, account]);

  const privateRows: PrivateRow[] = React.useMemo(() => {
    const ids: Record<LibraryKind, string[]> = {
      question: state.asks.map((a) => a.id),
      template: state.templates.map((t) => t.id),
      routine: state.routines.map((r) => r.id),
    };
    return LIBRARY_KINDS.flatMap((kind) =>
      ids[kind]
        .map((id) => shareable(state, kind, id))
        .filter((o): o is Outgoing => !!o)
        .map((o) => ({ kind, id: o.sourceId, title: o.title, line: o.summary, filing: o.filing })),
    );
  }, [state]);

  const onHalf: { filing: SharedFiling }[] = tab === 'private' ? privateRows : (shelf ?? []);
  const rails = React.useMemo(() => railsOf(onHalf.map((row) => row.filing), category), [onHalf, category]);
  const shows = (row: { filing: SharedFiling }) => filedUnder(row.filing, category, tag);

  const [sharing, setSharing] = React.useState<{ kind: LibraryKind; id: string } | null>(null);
  const [withdrawing, setWithdrawing] = React.useState<LibraryItem | null>(null);
  const [adopting, setAdopting] = React.useState<LibraryItem | null>(null);
  const [added, setAdded] = React.useState<Set<string>>(new Set());

  const filter = onHalf.length > 0 && (
    <FilingFilter
      categories={rails.categories}
      tags={rails.tags}
      counts={rails.counts}
      total={onHalf.length}
      category={category}
      tag={tag}
      onCategory={setCategory}
      onTag={setTag}
      noCategories={tab === 'private' ? 'None of yours is filed yet' : 'Nothing shared is filed yet'}
      noTags={category === 'all' ? 'No tags on any of these yet' : 'No tags under this category'}
    />
  );

  /** What a narrowed half says when nothing is left on it. */
  const narrowedAway = (
    <EmptyState>Nothing here is filed under that. Tap the lit chip again to see everything.</EmptyState>
  );

  return (
    <View style={styles.root}>
      <ScreenHeader title={publicOnly ? 'Public library' : 'Library'} onBack={onBack} compact
        right={<LibraryLink title="Public library" />} />

      {!publicOnly && <View style={styles.tabs}>
        <FilterRail>
          <TabChip label="Private" on={tab === 'private'} onPress={() => switchTo('private')} />
          <TabChip label="Public" on={tab === 'public'} onPress={() => switchTo('public')} />
        </FilterRail>
      </View>}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + nav.scrollClearance }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {itemLoading && <ActivityIndicator color={color.inkFaint} />}
        {itemError && <View style={styles.failed}>
          <Text style={styles.problem}>{itemError}</Text>
          <Pressable onPress={retryItem} accessibilityRole="button" accessibilityLabel="Retry this public item">
            <Text style={styles.shareWord}>Try again</Text>
          </Pressable>
        </View>}
        {tab === 'private' ? (
          <>
            <Text style={styles.blurb}>
              {canShare
                ? 'Share a definition under your public name. Routine block times are included; answers and places stay private.'
                : online
                  ? 'Yours alone. Guests can browse the public library but not share to it — make an account to share.'
                  : 'Yours alone. Browse the public library, or sign in to share.'}
            </Text>
            {privateRows.length === 0 && (
              <EmptyState>Nothing of yours yet — make a question, a template or a routine first.</EmptyState>
            )}
            {filter}
            {privateRows.length > 0 && !privateRows.some(shows) && narrowedAway}
            {LIBRARY_KINDS.map((kind) => {
              const rows = privateRows.filter((row) => row.kind === kind && shows(row));
              if (rows.length === 0) return null;
              return (
                <View key={kind}>
                  <SectionLabel>{KIND_HEADING[kind]}</SectionLabel>
                  <Card>
                    {rows.map((row, i) => {
                      const onShelf = mineOnShelf.get(sharedKey(kind, row.id));
                      return (
                        <View key={row.id} style={[styles.row, i > 0 && styles.rowDivided]}>
                          <View style={styles.rowText}>
                            <Text style={styles.rowTitle} numberOfLines={2}>
                              {row.title}
                            </Text>
                            <Text style={styles.rowLine} numberOfLines={1}>
                              {row.line}
                            </Text>
                            <FilingWords filing={row.filing} />
                          </View>
                          {onShelf ? (
                            <Pressable
                              onPress={() => setWithdrawing(onShelf)}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel={`${row.title} is shared. Take it off the public library`}
                            >
                              <Pill label="Shared" tone="good" />
                            </Pressable>
                          ) : canShare ? (
                            <Pressable
                              onPress={() => setSharing({ kind, id: row.id })}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel={`Share ${row.title} to the public library`}
                              style={({ pressed }) => [styles.share, pressed && styles.pressed]}
                            >
                              <Text style={styles.shareWord}>Share</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      );
                    })}
                  </Card>
                </View>
              );
            })}
          </>
        ) : loading && !shelf ? (
          <ActivityIndicator color={color.inkFaint} style={styles.loading} />
        ) : shelfError && !shelf ? (
          <View style={styles.failed}>
            <EmptyState>The library could not be reached: {shelfError}</EmptyState>
            <Pressable
              onPress={() => void refresh()}
              accessibilityRole="button"
              style={({ pressed }) => [styles.share, pressed && styles.pressed]}
            >
              <Text style={styles.shareWord}>Try again</Text>
            </Pressable>
          </View>
        ) : (shelf ?? []).length === 0 ? (
          <EmptyState>Nothing shared yet. Share one of yours from Private and it will be the first.</EmptyState>
        ) : (
          <>
            {filter}
            {!(shelf ?? []).some(shows) && narrowedAway}
            {shelfError && <Pressable onPress={() => void refresh()} accessibilityRole="button" accessibilityLabel="Retry community library">
              <Text style={styles.problem}>Community items unavailable. Try again.</Text>
            </Pressable>}
            {[...LIBRARY_KINDS].reverse().map((kind) => {
              const items = (shelf ?? []).filter((item) => item.kind === kind && shows(item));
              if (items.length === 0) return null;
              return (
                <View key={kind}>
                  <SectionLabel>{KIND_HEADING[kind]}</SectionLabel>
                  <Card>
                    {items.map((item, i) => {
                      const mine = item.authorId === account?.id;
                      const taken = added.has(item.id);
                      return (
                        <View key={item.id} style={[styles.row, i > 0 && styles.rowDivided]}>
                          <Pressable style={styles.rowText} onPress={() => setPreview(item)}
                            accessibilityRole="button" accessibilityLabel={`Preview ${item.title}`}>
                            <Text style={styles.rowTitle} numberOfLines={2}>
                              {item.title}
                            </Text>
                            <Text style={styles.rowLine} numberOfLines={2}>
                              <Text style={styles.author}>by {item.authorName}</Text>
                              {item.summary ? ` · ${item.summary}` : ''}
                            </Text>
                            <FilingWords filing={item.filing} />
                          </Pressable>
                          <LibraryLink itemId={item.id} title={item.title} />
                          {mine ? (
                            <Pill label="Yours" />
                          ) : taken ? (
                            <Pill label="Added" tone="accent" />
                          ) : (
                            <Pressable
                              onPress={() => publicOnly ? setPreview(item) : setAdopting(item)}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel={`Add ${item.title} to yours`}
                              style={({ pressed }) => [styles.plus, pressed && styles.pressed]}
                            >
                              <PlusGlyph size={16} tint={color.primaryInk} />
                            </Pressable>
                          )}
                        </View>
                      );
                    })}
                  </Card>
                </View>
              );
            })}
          </>
        )}
      </ScrollView>

      {preview && <BottomSheet onClose={() => setPreview(null)} closeLabel="Close preview">
        <View style={styles.sheet}>
          <FilingWords filing={preview.filing} />
          <Text style={type.h2}>{preview.title}</Text>
          <Text style={styles.rowLine}>by {preview.authorName}</Text>
          {preview.summary && <Text style={styles.note}>{preview.summary}</Text>}
          <LibraryPreview item={preview} />
          <PillRow>
            <LibraryLink itemId={preview.id} title={preview.title} />
            <ActionPill accessibilityLabel="Use this in my journal" onPress={() => {
              const item = preview;
              setPreview(null);
              if (onUse) onUse(item.id);
              else setAdopting(item);
            }} />
          </PillRow>
        </View>
      </BottomSheet>}

      {sharing && account && (
        <ShareSheet
          outgoing={shareable(state, sharing.kind, sharing.id)}
          name={publicName ?? account.email?.split('@')[0] ?? ''}
          onClose={() => setSharing(null)}
          onShare={async (outgoing, name) => {
            const failed = await publish(account.id, outgoing, name);
            if (failed) return failed.error;
            setPublicName(name.trim());
            setSharing(null);
            toast('Shared to the public library.');
            void refresh();
            return null;
          }}
        />
      )}

      {adopting && (
        <AdoptSheet
          item={adopting}
          onClose={() => setAdopting(null)}
          onAdd={(tagIds) => {
            const { where } = adoptShared(adopting, tagIds);
            setAdded((was) => new Set(was).add(adopting.id));
            setAdopting(null);
            toast(`Added to ${where}${adopting.kind === 'template' ? '.' : ', switched off until you set it up.'}`);
          }}
        />
      )}

      {withdrawing && (
        <WithdrawSheet
          item={withdrawing}
          onClose={() => setWithdrawing(null)}
          onWithdraw={async () => {
            const failed = await withdraw(withdrawing.id);
            if (failed) {
              toast(failed.error);
              return;
            }
            setWithdrawing(null);
            toast('Taken off the public library.');
            void refresh();
          }}
        />
      )}
    </View>
  );
}

/** Private or Public, as a chip on the rail the Questions filters use. */
function TabChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      style={[styles.tab, on && styles.tabOn]}
    >
      <Text style={[styles.tabWord, on && styles.tabWordOn]}>{label}</Text>
    </Pressable>
  );
}

/** Where a thing is filed, read-only, under its title. Nothing when it is filed nowhere. */
function FilingWords({ filing }: { filing: SharedFiling }) {
  if (!filing.category && filing.tags.length === 0) return null;
  return (
    <View style={styles.words}>
      {filing.category && <TagWord tag={asTag(filing.category, true)} heading />}
      {filing.tags.map((word) => (
        <TagWord key={word.label} tag={asTag(word, false)} />
      ))}
    </View>
  );
}

/**
 * What sharing one thing asks: what it is called there, a line on what it is
 * for, and the name to show it under — then says what does not go with it.
 *
 * Its filing opens the sheet, read-only: it goes with it as words, and is
 * changed on the thing itself rather than here, so what is shared never
 * disagrees with where it sits in your own journal.
 */
function ShareSheet({
  outgoing,
  name: startName,
  onClose,
  onShare,
}: {
  outgoing: Outgoing | null;
  name: string;
  onClose: () => void;
  /** Resolves to an error to show, or null once it is on the shelf. */
  onShare: (outgoing: Outgoing, name: string) => Promise<string | null>;
}) {
  const state = useStore();
  const [title, setTitle] = React.useState(outgoing?.title ?? '');
  const [summary, setSummary] = React.useState(outgoing?.summary ?? '');
  const [name, setName] = React.useState(startName);
  const [sending, setSending] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  if (!outgoing) return null;
  const ready = !!title.trim() && !!name.trim() && !sending;

  const send = async () => {
    if (!ready) return;
    setSending(true);
    setProblem(await onShare({ ...outgoing, title, summary }, name));
    setSending(false);
  };

  return (
    <BottomSheet onClose={onClose} closeLabel="Close without sharing">
      <View style={styles.sheet}>
        <EntryFiling
          scope={SCOPE_OF[outgoing.kind]}
          tagIds={filedAs(state, outgoing.kind, outgoing.sourceId)}
          onChange={() => {}}
          editing={false}
        />
        <Text style={type.h2}>Share to the library</Text>
        <VoiceField
          value={title}
          onChangeText={setTitle}
          accessibilityLabel="What it is called in the library"
          placeholder="What it is called"
          placeholderTextColor={color.inkFaint}
          boxed
          style={styles.input}
        />
        <VoiceField
          value={summary}
          onChangeText={setSummary}
          multiline
          accessibilityLabel="What it is for"
          placeholder="What it is for — optional"
          placeholderTextColor={color.inkFaint}
          boxed
          style={[styles.input, styles.inputTall]}
        />
        <Text style={styles.fieldLabel}>Shown as</Text>
        <VoiceField
          value={name}
          onChangeText={setName}
          accessibilityLabel="The name it is shown under"
          placeholder="Your name in the library"
          placeholderTextColor={color.inkFaint}
          maxLength={40}
          boxed
          style={styles.input}
        />
        <Text style={styles.note}>
          {outgoing.kind === 'routine' ? 'Block times and question assignments are included. ' : ''}
          Answers and places stay private. Others get their own copy.
        </Text>
        {problem && <Text style={styles.problem}>{problem}</Text>}
        <PillRow>
          <ActionPill kind="cancel" onPress={onClose} accessibilityLabel="Close without sharing" />
          <ActionPill
            disabled={!ready}
            onPress={() => void send()}
            accessibilityLabel="Share it"
          />
        </PillRow>
      </View>
    </BottomSheet>
  );
}

/**
 * Adding something off the shelf: where it files in your journal, then what
 * it is.
 *
 * The filing opens on your own category and tags wherever they have the same
 * names as its author's — `matchFiling` — and is yours to change before it is
 * added. Where its author filed it under words you have not got, "Use theirs"
 * makes them in your journal and files it there; nothing is made without
 * being asked. See RULES §10 for why the filing comes first.
 */
function AdoptSheet({
  item,
  onClose,
  onAdd,
}: {
  item: LibraryItem;
  onClose: () => void;
  onAdd: (tagIds: string[]) => void;
}) {
  const state = useStore();
  const scope = SCOPE_OF[item.kind];
  const [tagIds, setTagIds] = React.useState(() => matchFiling(getState(), item.filing, scope));
  const theirs = !!item.filing.category || item.filing.tags.length > 0;

  return (
    <BottomSheet onClose={onClose} closeLabel="Close without adding">
      <View style={styles.sheet}>
        <EntryFiling scope={scope} tagIds={tagIds} onChange={setTagIds} />
        <AfterFiling filed={isFiled(state, tagIds, scope)} style={styles.sheetRest}>
          <Text style={type.h2} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={styles.rowLine} numberOfLines={2}>
            <Text style={styles.author}>by {item.authorName}</Text>
            {item.summary ? ` · ${item.summary}` : ''}
          </Text>
          {theirs && (
            <View style={styles.theirs}>
              <Text style={styles.note}>{item.authorName} filed it under</Text>
              <FilingWords filing={item.filing} />
              {missingWords(state, item.filing, scope) && (
                <Pressable
                  onPress={() => setTagIds(takeTheirFiling(item.filing, scope))}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${item.authorName}'s category and tags, making the ones you have not got`}
                  style={({ pressed }) => [styles.share, pressed && styles.pressed]}
                >
                  <Text style={styles.shareWord}>Use theirs</Text>
                </Pressable>
              )}
            </View>
          )}
          <LibraryPreview item={item} />
          <Text style={styles.note}>
            {item.kind === 'template' ? 'Your copy. Edit it anytime.' : 'Off until you set it up. Your copy stays independent.'}
          </Text>
          <PillRow>
            <ActionPill kind="cancel" onPress={onClose} accessibilityLabel="Close without adding" />
            <ActionPill onPress={() => onAdd(tagIds)} accessibilityLabel="Add it to yours" />
          </PillRow>
        </AfterFiling>
      </View>
    </BottomSheet>
  );
}

/** Taking one of yours off the shelf. A delete, so it asks twice. */
function WithdrawSheet({
  item,
  onClose,
  onWithdraw,
}: {
  item: LibraryItem;
  onClose: () => void;
  onWithdraw: () => void;
}) {
  const [armed, setArmed] = React.useState(false);
  return (
    <BottomSheet onClose={onClose} closeLabel="Keep it shared">
      <View style={styles.sheet}>
        <Text style={type.h2} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.note}>
          In the public library as {item.authorName}. Taking it off stops anyone new adding it;
          copies already made are theirs and stay.
        </Text>
        <PillRow>
          <ActionPill kind="cancel" onPress={onClose} accessibilityLabel="Keep it shared" />
          <ActionPill
            kind="delete"
            armed={armed}
            onPress={() => (armed ? onWithdraw() : setArmed(true))}
            accessibilityLabel={armed ? 'Take it off for good' : 'Take it off the public library'}
          />
        </PillRow>
      </View>
    </BottomSheet>
  );
}

const TAB_H = 30;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  tabs: { paddingHorizontal: space(4), paddingTop: space(3) },
  tab: {
    height: TAB_H,
    paddingHorizontal: space(4),
    borderRadius: TAB_H / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: { backgroundColor: color.card, ...hairline },
  tabWord: { ...type.small, color: color.inkSoft },
  tabWordOn: { fontFamily: font.semibold, color: color.ink },

  scroll: { flex: 1 },
  content: { paddingHorizontal: space(4), paddingTop: space(3), gap: space(3) },
  blurb: { ...type.small, color: color.inkSoft },
  loading: { marginTop: space(6) },
  failed: { gap: space(3), alignItems: 'flex-start' },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingHorizontal: space(4),
    paddingVertical: space(3),
  },
  rowDivided: { borderTopWidth: hairline.borderWidth, borderTopColor: color.line },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { ...type.body, fontFamily: font.medium },
  rowLine: { ...type.small },
  author: { fontFamily: font.semibold, color: color.ink },
  /** A row's filing, read-only: the category's pill, then its tags. */
  words: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(1.5), marginTop: space(1) },

  share: {
    paddingHorizontal: space(3),
    paddingVertical: space(1.5),
    borderRadius: radius.full,
    ...hairline,
  },
  shareWord: { ...type.small, fontFamily: font.semibold, color: color.primaryInk },
  plus: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...hairline,
  },
  pressed: { backgroundColor: color.sunken },

  sheet: { paddingHorizontal: space(4), paddingBottom: space(4), gap: space(3) },
  /** Everything under the filing, spaced as the sheet itself is. */
  sheetRest: { gap: space(3) },
  /** Its author's filing, and the way to take it as it is. */
  theirs: { gap: space(2), alignItems: 'flex-start' },
  input: { ...type.body, color: color.ink },
  inputTall: { minHeight: 64, textAlignVertical: 'top' },
  fieldLabel: { ...type.eyebrow },
  note: { ...type.small, color: color.inkSoft },
  problem: { ...type.small, color: color.dangerInk },
});
