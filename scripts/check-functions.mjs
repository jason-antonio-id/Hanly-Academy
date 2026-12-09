import fs from 'node:fs';
import path from 'node:path';

const API_DIR = path.resolve(process.cwd(), 'api');
const MAX_VERCEL_FUNCTIONS = 10;

function collectFunctions(dir, relPrefix = '') {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.name.startsWith('_')) continue;
    const fullPath = path.join(dir, entry.name);
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      files.push(...collectFunctions(fullPath, relPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(`api/${relPath}`);
    }
  }

  return files;
}

const functions = collectFunctions(API_DIR).sort();

console.log(`check:functions found ${functions.length} Vercel serverless function(s) (max ${MAX_VERCEL_FUNCTIONS}):`);
for (const fn of functions) {
  console.log(`  - ${fn}`);
}

if (functions.length > MAX_VERCEL_FUNCTIONS) {
  console.error(
    `FAILED: ${functions.length} Vercel functions exceed safety limit ${MAX_VERCEL_FUNCTIONS} (Vercel Hobby cap is 12).`
  );
  process.exit(1);
}

console.log('check:functions passed.');
