import type { Config, EvidenceRun, SanitizedRun } from '../domain/contracts.ts';
import { parseRun } from '../domain/schema.ts';
import { hash } from '../util/hash.ts';
export class Sanitizer {
  redactions = 0;
  truncations = 0;
  policy: Config['privacy'];
  constructor(policy: Config['privacy']) { this.policy = policy; }
  text(value: string): string {
    let text = value.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '');
    const mask = (pattern: RegExp, replacement: string) => {
      text = text.replace(pattern, (...args: unknown[]) => {
        this.redactions++;
        return replacement.replace('$1', typeof args[1] === 'string' ? args[1] : '');
      });
    };
    for (const literal of [...this.policy.literals].sort((a, b) => b.length - a.length))
      mask(new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '[REDACTED]');
    mask(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g, '[PRIVATE_KEY]');
    mask(/^\s*(?:cookie|set-cookie|authorization)\s*:[^\r\n]*/gim, '[SENSITIVE_HEADER]');
    mask(/\bBearer\s+[^\s"'<>;,}]+/gi, 'Bearer [SECRET]');
    mask(/((?:["']?)(?:password|passwd|pwd|token|secret|api[_-]?key|authorization|cookie|set-cookie)(?:["']?)\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;}]+)/gi, '$1[SECRET]');
    mask(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[JWT]');
    mask(/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[ACCESS_KEY]');
    mask(/\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)\b/g, '[ACCESS_TOKEN]');
    mask(/https?:\/\/[^\s<>"']+/gi, '[URL]');
    mask(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[EMAIL]');
    mask(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP]');
    // Mask UUIDs before long numeric identifiers so digit-only UUIDs normalize consistently.
    mask(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[UUID]');
    mask(/\b(?:\d[ -]?){12,19}\b/g, '[LONG_NUMBER]');
    mask(/(?:[A-Za-z]:[\\/](?:Users|home)[\\/][^\s\\/]+|\/home\/[^\s/]+|\/Users\/[^\s/]+)/gi, '[HOME]');
    if (text.length > this.policy.maxTextLength) { text = text.slice(0, this.policy.maxTextLength) + ' [TRUNCATED]'; this.truncations++; }
    return text;
  }
  value<T>(value: T): T {
    if (typeof value === 'string') return this.text(value) as T;
    if (Array.isArray(value)) return value.map(item => this.value(item)) as T;
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, this.value(item)])) as T;
    return value;
  }
  run(input: EvidenceRun): SanitizedRun {
    const opaque = { ...input, attempts: input.attempts.map(a => ({ ...a,
      sourceTestId: `source-${hash({ sourceTestId: a.sourceTestId, project: a.project, file: a.file })}` })) };
    return parseRun(this.value(opaque)) as SanitizedRun;
  }
}
