import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(process.cwd(), 'src');
const BAD_PATTERN = /\.toISOString\(\)\.(?:split|slice)\s*\(/g;

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

const files = walk(ROOT_DIR);
const violations = [];

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);
  lines.forEach((line, idx) => {
    // Allow explanatory comments in lib/date.ts or test assertions in __tests__
    if (file.includes(`${path.sep}__tests__${path.sep}`)) return;
    if (line.trim().startsWith('*') || line.trim().startsWith('//')) return;
    if (BAD_PATTERN.test(line)) {
      violations.push({
        file: path.relative(process.cwd(), file),
        line: idx + 1,
        text: line.trim(),
      });
    }
    BAD_PATTERN.lastIndex = 0;
  });
}

if (violations.length > 0) {
  console.error('Date safety check failed! Found UTC toISOString().split / toISOString().slice calls:');
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} -> ${v.text}`);
  }
  process.exit(1);
}

console.log(`check:dates passed (${files.length} files scanned, 0 UTC date bugs).`);
