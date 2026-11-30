import fs from 'node:fs';
import path from 'node:path';

const TARGET_DIRS = ['src/screens', 'src/components'];
const EXCLUDED_FILES = new Set([
  'src/components/CertificateDocument.tsx',
  'src/screens/VerifikasiSertifikatScreen.tsx',
]);

// Matches Tailwind arbitrary hex colors and bare hex literals in JSX/TSX
const ARBITRARY_HEX_RE = /(?:bg|text|border|ring|from|via|to|fill|stroke|outline|decoration|divide|placeholder|accent)-\[#[0-9A-Fa-f]{3,8}[^\]]*\]/g;
const RAW_HEX_RE = /#[0-9A-Fa-f]{3,8}\b/g;

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

const files = TARGET_DIRS.flatMap((d) => walk(path.resolve(process.cwd(), d)));
const violations = [];

for (const file of files) {
  const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
  if (EXCLUDED_FILES.has(rel)) continue;

  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;

    const arbMatches = line.match(ARBITRARY_HEX_RE) || [];
    const rawMatches = (line.match(RAW_HEX_RE) || []).filter(
      (hex) => !line.includes(`#${hex}`) && !trimmed.startsWith('/*')
    );

    if (arbMatches.length > 0 || rawMatches.length > 0) {
      violations.push({
        file: rel,
        line: idx + 1,
        tokens: Array.from(new Set([...arbMatches, ...rawMatches])).join(', '),
      });
    }
  });
}

if (violations.length > 0) {
  console.error(`check:tokens failed! Found ${violations.length} line(s) with hex color literals outside index.css / certificate / logo:`);
  for (const v of violations.slice(0, 60)) {
    console.error(`  ${v.file}:${v.line} -> ${v.tokens}`);
  }
  if (violations.length > 60) {
    console.error(`  ... and ${violations.length - 60} more.`);
  }
  process.exit(1);
}

console.log(`check:tokens passed (${files.length} files scanned, 0 hex color literals).`);
