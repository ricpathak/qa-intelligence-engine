import { mkdir, writeFile } from 'node:fs/promises';
import { runSchema, configSchema } from '../src/domain/schema.ts';
await mkdir('schemas', { recursive: true });
for (const [name, schema] of Object.entries({ 'evidence-run': runSchema, 'qie-config': configSchema }))
  await writeFile(`schemas/${name}.schema.json`, JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', ...schema }, null, 2) + '\n');
