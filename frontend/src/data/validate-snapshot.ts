import { readFileSync } from 'node:fs';
import { parseSnapshot } from './snapshot';
for (const file of process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['fixtures/dashboard.json']) {
  const snapshot = parseSnapshot(JSON.parse(readFileSync(file, 'utf8')));
  console.log(`${file}: valid (${snapshot.repositories.length} repositories)`);
}
