import type { Attempt, Classification, Rule } from '../domain/contracts.ts';
export function classify(attempt: Attempt, rules: readonly Rule[]): Classification {
  const fields = { message: attempt.error?.message ?? '', stack: attempt.error?.stack ?? '',
    logs: attempt.logs.join('\n'), title: attempt.title, tags: attempt.tags.join('\n') };
  const matches = (c: Rule['all'][number]) => fields[c.field].toLowerCase().includes(c.contains.toLowerCase());
  const matched = rules.filter(r => r.all.every(matches) && (!r.any.length || r.any.some(matches)))
    .sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const first = matched[0];
  if (!first) return { category: 'unknown', strength: 0, matchedRuleIds: [], conflicting: false,
    explanation: 'No deterministic rule matched. Additional investigation is required.', status: 'suspected' };
  const conflicting = new Set(matched.map(r => r.category)).size > 1;
  return { category: first.category, strength: conflicting ? Math.min(0.49, first.strength) : first.strength,
    matchedRuleIds: matched.map(r => r.id), conflicting, explanation: first.explanation, status: 'suspected' };
}
