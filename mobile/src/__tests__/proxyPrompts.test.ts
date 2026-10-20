import fs from 'fs';
import path from 'path';

const ROOT = path.join(__dirname, '..', '..', '..');
const read = (...parts: string[]) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

const PROMPTS = [
  'EXTRACT_SYSTEM',
  'SEGMENT_SYSTEM',
  'SUMMARISE_SYSTEM',
  'DAY_SUMMARY_SYSTEM',
  'INTERVIEW_SYSTEM',
  'ASSISTANT_SYSTEM',
  'COMPOSE_SYSTEM',
  'SLEEP_SYSTEM',
];

/**
 * One copy of the AI's prompts, which local dev reads from production.
 *
 * `server/server.js` held its own copies, and the assistant's drifted — local
 * dev offered an act production had dropped and never heard of one it had —
 * so testing against it was testing a different assistant from the one that
 * ships. If this stops holding, the copies are back and will part again.
 */
describe('the local AI proxy', () => {
  const server = read('server', 'server.js');
  const production = read('netlify', 'functions', 'lib', 'ai.mjs');

  it('keeps no prompt of its own', () => {
    for (const name of PROMPTS) {
      expect(server).not.toMatch(new RegExp(`\\b${name}\\s*=\\s*\``));
    }
  });

  it('reads every prompt from the module production uses', () => {
    expect(server).toMatch(/'netlify',\s*'functions',\s*'lib',\s*'ai\.mjs'/);
    for (const name of PROMPTS) {
      expect(production).toMatch(new RegExp(`export const ${name} = \``));
      expect(server).toMatch(new RegExp(`^\\s*${name},$`, 'm'));
    }
  });

  it('uses the same default transcription model in local dev and production', () => {
    const model = /const TRANSCRIBE_MODEL = process\.env\.OPENAI_TRANSCRIBE_MODEL \|\| '([^']+)'/;
    expect(server.match(model)?.[1]).toBe(production.match(model)?.[1]);
  });
});
