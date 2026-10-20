/** Keep the SQL publication tied to the app's checked public definitions. */
function librarySeed(items, schema) {
  const migration = schema.match(/-- BEGIN PUBLIC STARTER MIGRATION[\s\S]+?-- END PUBLIC STARTER MIGRATION/)?.[0];
  if (!migration) throw new Error('The starter migration is missing from schema.sql');
  const literal = (value) => "'" + value.replace(/'/g, "''") + "'";
  const rows = items.map((item) => {
    if (item.sourceId.length > 80 || Buffer.byteLength(JSON.stringify(item.payload)) > 16384) throw new Error('Starter exceeds database limits');
    return '  (' + [
      'null', literal(item.kind), literal(item.sourceId), literal(item.title), literal(item.summary || ''),
      literal(JSON.stringify(item.payload)) + '::jsonb', literal(JSON.stringify(item.filing)) + '::jsonb',
    ].join(', ') + ')';
  });
  return `-- Generated from sampleLibrary() and schema.sql; never edit the rows by hand.
-- Regenerate: UPDATE_PUBLIC_LIBRARY_SQL=1 npm --prefix mobile test -- --runInBand --runTestsByPath src/lib/__tests__/sampleLibrary.test.ts
-- Apply as postgres to raw1 journal (eleywszucoclmnmhlazi).
-- No auth users, private journal rows, answers or places are created.
begin;
${migration}
insert into public.tracker_library_items (author_id, kind, source_id, title, summary, payload, filing)
values
${rows.join(',\n')}
on conflict (kind, source_id) where author_id is null do update set
  title = excluded.title, summary = excluded.summary,
  payload = excluded.payload, filing = excluded.filing;
commit;
notify pgrst, 'reload schema';
select kind, count(*) as published_samples
from public.tracker_library_items
where author_id is null and source_id like 'sample-%'
group by kind order by kind;
`;
}

module.exports = { librarySeed };
