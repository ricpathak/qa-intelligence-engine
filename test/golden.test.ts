import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/pipeline/analyze.ts';
import { config, fixture, runWith } from './helpers.ts';
const seed = fixture('evaluation/golden-seed.json') as { cases: { id: string; message: string; tags: string[]; category: string; reviewRequired: boolean }[] };
for (const c of seed.cases) test(`synthetic golden seed: ${c.id}`, () => {
  const f = analyze(runWith(c.message, { tags: c.tags }), config()).findings[0]!;
  assert.equal(f.classification.category, c.category); assert.equal(f.review.required, c.reviewRequired);
});
