import type { Config, Impact, Severity } from '../domain/contracts.ts';
const rank: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
export const highest = (values: Severity[]): Severity => [...values].sort((a, b) => rank[a] - rank[b])[0] ?? 'medium';
export const unique = (values: string[]): string[] => [...new Set(values)].sort();
export function mapImpact(tags: string[], config: Config): Impact {
  const matches = config.ownership.filter(m => tags.includes(m.tag)), owners = unique(matches.map(m => m.owner));
  return { severity: highest(matches.map(m => m.severity)), owners, components: unique(matches.map(m => m.component)),
    journeys: unique(matches.map(m => m.journey)), basis: matches.map(m => `${m.tag}: ${m.rationale}`).sort(),
    mappingStatus: !matches.length ? 'unmapped' : owners.length > 1 ? 'ambiguous' : 'mapped', assessment: 'potential-exposure' };
}
