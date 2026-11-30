import { createHash } from 'node:crypto';
export function canonical(value: unknown): string {
  if (value === undefined) throw new Error('Undefined cannot be hashed');
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
}
export const hash = (value: unknown): string => createHash('sha256').update(canonical(value)).digest('hex');
export const byteHash = (text: string): string => createHash('sha256').update(text).digest('hex');
