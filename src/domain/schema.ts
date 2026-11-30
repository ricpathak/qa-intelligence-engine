import type { Config, EvidenceRun } from './contracts.ts';
export interface Schema {
  type: 'string' | 'number' | 'integer' | 'array' | 'object';
  enum?: readonly string[]; const?: string; default?: unknown; minLength?: number; maxLength?: number;
  minimum?: number; maximum?: number; maxItems?: number; pattern?: string;
  items?: Schema; properties?: Record<string, Schema>; required?: string[]; additionalProperties?: boolean;
}
export class InputError extends Error {
  constructor() { super('Input does not satisfy the supported contract'); this.name = 'InputError'; }
}
const fail = (): never => { throw new InputError(); };
/** Only the fixed schema subset below is supported. Never accept schemas from input. */
export function decode(input: unknown, schema: Schema, depth = 0): unknown {
  if (depth > 60) return fail();
  if (input === undefined) {
    if ('default' in schema) return decode(structuredClone(schema.default), { ...schema, default: undefined }, depth + 1);
    return fail();
  }
  if (schema.type === 'string') {
    if (typeof input !== 'string' || input.length < (schema.minLength ?? 0) || input.length > (schema.maxLength ?? 100_000) ||
      (schema.enum && !schema.enum.includes(input)) || (schema.const !== undefined && input !== schema.const) ||
      (schema.pattern && !new RegExp(schema.pattern).test(input))) return fail();
    return input;
  }
  if (schema.type === 'number' || schema.type === 'integer') {
    if (typeof input !== 'number' || !Number.isFinite(input) || (schema.type === 'integer' && !Number.isSafeInteger(input)) ||
      input < (schema.minimum ?? -Infinity) || input > (schema.maximum ?? Infinity)) return fail();
    return input;
  }
  if (schema.type === 'array') {
    if (!Array.isArray(input) || input.length > (schema.maxItems ?? 100_000) || !schema.items) return fail();
    return input.map(item => decode(item, schema.items!, depth + 1));
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fail();
  const prototype: unknown = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) return fail();
  const record = input as Record<string, unknown>, properties = schema.properties ?? {};
  if (schema.additionalProperties === false && Object.keys(record).some(key => !Object.hasOwn(properties, key))) return fail();
  if (schema.required?.some(key => !Object.hasOwn(record, key))) return fail();
  return Object.fromEntries(Object.entries(properties).flatMap(([key, value]) => {
    const present = Object.hasOwn(record, key);
    return present || 'default' in value ? [[key, decode(present ? record[key] : undefined, value, depth + 1)]] : [];
  }));
}
const str = (maxLength = 100_000, minLength = 0): Schema => ({ type: 'string', maxLength, minLength });
const list = (items: Schema, maxItems: number, defaultValue?: unknown[]): Schema => ({ type: 'array', items, maxItems,
  ...(defaultValue ? { default: defaultValue } : {}) });
const obj = (properties: Record<string, Schema>, required: string[]): Schema => ({ type: 'object', properties, required, additionalProperties: false });
const integer = (maximum: number, defaultValue?: number): Schema => ({ type: 'integer', minimum: 0, maximum,
  ...(defaultValue !== undefined ? { default: defaultValue } : {}) });
const category: Schema = { type: 'string', enum: ['authentication', 'locator', 'assertion', 'network', 'timeout', 'test-data', 'environment'] };
const condition = obj({ field: { type: 'string', enum: ['message', 'stack', 'logs', 'title', 'tags'] }, contains: str(256, 1) }, ['field', 'contains']);
export const runSchema: Schema = obj({
  schemaVersion: { type: 'string', const: '1.0' }, runId: str(1000, 1), framework: str(100, 1), environment: str(100, 1),
  attempts: list(obj({ sourceTestId: str(2000, 1), project: { ...str(1000), default: 'default' }, file: str(4000), title: str(4000, 1),
    tags: list(str(1000), 100, []), attempt: integer(1000, 0),
    status: { type: 'string', enum: ['passed', 'failed', 'timedOut', 'skipped', 'interrupted'] },
    expectedStatus: { type: 'string', enum: ['passed', 'failed', 'skipped'], default: 'passed' },
    durationMs: { type: 'number', minimum: 0, default: 0 },
    error: obj({ message: str(), stack: { ...str(), default: '' } }, ['message']), logs: list(str(), 200, [])
  }, ['sourceTestId', 'file', 'title', 'status']), 100_000)
}, ['schemaVersion', 'runId', 'framework', 'environment', 'attempts']);
export const configSchema: Schema = obj({
  schemaVersion: { type: 'string', const: '1.0' },
  privacy: { ...obj({ literals: list(str(1000, 1), 200, []), maxTextLength: { type: 'integer', minimum: 256, maximum: 20000, default: 8000 } }, []), default: {} },
  rules: list(obj({ id: { ...str(80, 1), pattern: '^[a-z0-9-]+$' }, priority: integer(10000), category,
    strength: { type: 'number', minimum: 0, maximum: 1 }, explanation: str(2000, 1), all: list(condition, 20, []), any: list(condition, 20, [])
  }, ['id', 'priority', 'category', 'strength', 'explanation']), 200),
  ownership: list(obj({ tag: str(100, 1), component: str(200, 1), owner: str(200, 1), journey: str(200, 1),
    severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] }, rationale: str(2000)
  }, ['tag', 'component', 'owner', 'journey', 'severity', 'rationale']), 500, [])
}, ['schemaVersion', 'rules']);
export const parseRun = (input: unknown): EvidenceRun => decode(input, runSchema) as EvidenceRun;
export function parseConfig(input: unknown): Config {
  const result = decode(input, configSchema) as Config;
  if (new Set(result.rules.map(r => r.id)).size !== result.rules.length ||
    new Set(result.ownership.map(o => o.tag)).size !== result.ownership.length ||
    result.rules.some(r => !r.all.length && !r.any.length)) return fail();
  return result;
}
