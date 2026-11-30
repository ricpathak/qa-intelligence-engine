import { hash } from '../util/hash.ts';
export interface AuditEvent {
  sequence: number; analysisId: string; timestamp: string; type: string;
  data: Record<string, number | string>; previousHash: string; hash: string;
}
export function createAudit(analysisId: string, timestamp: string, events: { type: string; data: AuditEvent['data'] }[]): AuditEvent[] {
  let previousHash = '0'.repeat(64);
  return events.map((event, sequence) => {
    const body = { sequence, analysisId, timestamp, ...event, previousHash }, record = { ...body, hash: hash(body) };
    previousHash = record.hash; return record;
  });
}
export function verifyAudit(events: AuditEvent[]): boolean {
  let previousHash = '0'.repeat(64);
  return events.length > 0 && events.every((event, index) => {
    const { hash: digest, ...body } = event;
    if (event.sequence !== index || event.previousHash !== previousHash || hash(body) !== digest) return false;
    previousHash = digest; return true;
  });
}
