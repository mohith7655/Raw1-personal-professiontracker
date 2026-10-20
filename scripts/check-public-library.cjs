/** Public-key read-back only. It cannot publish or bypass row security. */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const config = Object.fromEntries(fs.readFileSync(path.join(root, 'mobile/.env'), 'utf8')
  .split(/\r?\n/).flatMap((line) => {
    const match = /^(EXPO_PUBLIC_SUPABASE_(?:URL|PUBLISHABLE_KEY))=(.*)$/.exec(line);
    return match ? [[match[1], match[2].trim().replace(/^['"]|['"]$/g, '')]] : [];
  }));
const expected = JSON.parse(fs.readFileSync(path.join(root, 'artifacts/sample-library.json'), 'utf8'));
const canonical = (value) => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value;
const equal = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

(async () => {
  const response = await fetch(`${config.EXPO_PUBLIC_SUPABASE_URL}/rest/v1/tracker_library_items?select=id,kind,source_id,title,summary,payload,filing&author_id=is.null&limit=1000`, {
    headers: { apikey: config.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY }, signal: AbortSignal.timeout(20000),
  });
  const rows = await response.json();
  if (!response.ok || !Array.isArray(rows)) throw new Error('Public read failed: ' + response.status);
  const missing = [], mismatches = [];
  for (const sample of expected) {
    const row = rows.find((item) => item.source_id === sample.sourceId && item.kind === sample.kind);
    if (!row) { missing.push(sample.sourceId); continue; }
    if (row.title !== sample.title || row.summary !== sample.summary || !equal(row.payload, sample.payload) || !equal(row.filing, sample.filing)) mismatches.push(sample.sourceId);
  }
  const result = { checkedAt: new Date().toISOString(), project: config.EXPO_PUBLIC_SUPABASE_URL,
    expected: expected.length, published: expected.length - missing.length, missing, mismatches,
    passed: missing.length === 0 && mismatches.length === 0 };
  fs.writeFileSync(path.join(root, 'artifacts/public-library-readback.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  if (!result.passed) process.exitCode = 1;
})().catch((error) => { console.error(error.cause?.code || error.message); process.exitCode = 1; });
