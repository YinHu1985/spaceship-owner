import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(entry => {
    const file = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : /\.(?:m?js)$/.test(entry.name) ? [file] : [];
  }));
  return nested.flat();
}

// New domain modules are checked automatically; no manually maintained file list.
const files = ['server.mjs', ...await sourceFiles('src'), ...await sourceFiles('scripts')].sort();
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    console.error(`Syntax check failed: ${file}\n${result.stderr || result.error || ''}`);
    process.exit(1);
  }
}
console.log(`Syntax checked ${files.length} JavaScript modules.`);
