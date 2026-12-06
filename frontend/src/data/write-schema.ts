import { z } from 'zod';
import { writeFileSync, mkdirSync } from 'node:fs';
import { snapshotSchema } from './snapshot';
mkdirSync('schemas', { recursive: true });
writeFileSync(
  'schemas/snapshot.schema.json',
  JSON.stringify(z.toJSONSchema(snapshotSchema, { io: 'input' }), null, 2) + '\n',
);
