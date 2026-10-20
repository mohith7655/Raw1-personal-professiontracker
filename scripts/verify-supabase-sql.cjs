/** Real PostgreSQL validation in memory; this does not connect to Supabase. */
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const dependency = createRequire(path.join(root, 'artifacts/sql-validation/package.json'));
const { PGlite } = dependency('@electric-sql/pglite');

(async () => {
  const db = new PGlite();
  const checks = [];
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key,created_at timestamptz default now());
      insert into auth.users(id) values
        ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
      create function auth.jwt() returns jsonb language sql stable as
        $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
      create function auth.uid() returns uuid language sql stable as
        $$ select (auth.jwt()->>'sub')::uuid $$;
      grant usage on schema auth to anon,authenticated;
    `);
    const read = (file) => fs.readFileSync(path.join(root, 'supabase', file), 'utf8');
    await db.exec(read('schema.sql'));
    await db.exec(read('schema.sql'));
    checks.push({ test: 'Schema applies twice without relying on default private-table grants', passed: true });
    await db.exec(read('seed-library.sql'));
    const before = (await db.query('select id,source_id from tracker_library_items order by source_id')).rows;
    await db.exec(read('seed-library.sql'));
    const after = (await db.query('select id,source_id from tracker_library_items order by source_id')).rows;
    if (before.length !== 36 || JSON.stringify(before) !== JSON.stringify(after)) throw new Error('Starters duplicated or changed id on reapply');
    checks.push({ test: '36 public starters retain stable rows across publication reruns', passed: true });
    for (const file of ['verify-library.sql', 'verify-cloud.sql']) {
      const results = await db.exec(read(file));
      if (!results.some((result) => result.rows?.some((row) => row.result === 'PASS'))) throw new Error(file + ' did not return PASS');
      checks.push({ test: file, passed: true });
    }
    const count = (await db.query('select count(*)::int as rows from tracker_ideas')).rows[0].rows;
    if (count !== 0) throw new Error('Rollback verification left a private fixture behind');
    checks.push({ test: 'Verification rolls back private fixtures', passed: true });
    fs.writeFileSync(path.join(root, 'artifacts/sql-validation-results.json'), JSON.stringify({ scope: 'Local in-memory PostgreSQL; not a live Supabase test', checks }, null, 2));
    console.log(JSON.stringify(checks, null, 2));
  } finally {
    await db.close();
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
