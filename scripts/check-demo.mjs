import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const EXCLUDE_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  'public',
  '__tests__',
  'tests',
]);

const EXCLUDE_FILES = new Set([
  path.join(ROOT, 'scripts', 'check-demo.mjs'),
  path.join(ROOT, 'scripts', 'check-secrets.mjs'),
  path.join(ROOT, 'package.json'),
  path.join(ROOT, 'package-lock.json'),
]);

const EXT_ALLOW = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.html', '.css', '.sql', '.md']);

const FORBIDDEN_PATTERNS = [
  { name: 'Ayu Lestari', regex: /Ayu Lestari/i },
  { name: 'Budi Santoso', regex: /Budi Santoso/i },
  { name: 'Putri Ayu', regex: /Putri Ayu/i },
  { name: 'Siti (demo)', regex: /\bSiti\b/ },
  { name: 'Chen Laoshi', regex: /Chen Laoshi/i },
  { name: 'Chen Wei', regex: /Chen Wei/i },
  { name: '陈老师', regex: /陈老师/ },
  { name: 'HNL- serial', regex: /HNL-/ },
  { name: '500+ Mahasiswa', regex: /500\+\s*Mahasiswa/i },
  { name: '98% Lulus', regex: /98%\s*Lulus/i },
  { name: 'zoom.us/j/', regex: /zoom\.us\/j\//i },
  { name: 'Guru Bersertifikat', regex: /Guru Bersertifikat/i },
  { name: 'Penguji Resmi', regex: /Penguji Resmi/i },
  { name: 'CTCSOL', regex: /\bCTCSOL\b/i },
  { name: 'CLEC', regex: /\bCLEC\b/i },
  { name: 'BLCU', regex: /\bBLCU\b/i },
  { name: 'JADWAL LIBUR', regex: /JADWAL LIBUR/i },
  { name: 'care@hanly', regex: /care@hanly/i },
  { name: '812-8888', regex: /812-8888/ },
  { name: '812-8840', regex: /812-8840/ },
  { name: 'chen.laoshi', regex: /chen\.laoshi/i },
  { name: 'ayu.lestari', regex: /ayu\.lestari/i },
  { name: 'budi.santoso', regex: /budi\.santoso/i },
  { name: 'STUDENT_DEMO', regex: /STUDENT_DEMO/ },
  { name: 'TEACHER_DISPLAY_NAME', regex: /TEACHER_DISPLAY_NAME/ },
  { name: 'isDemoDataEnabled', regex: /isDemoDataEnabled/ },
  { name: 'generateSeedDatabase', regex: /generateSeedDatabase/ },
  { name: 'generateAiDemoSeed', regex: /generateAiDemoSeed/ },
  { name: 'resetDemoSeedData', regex: /resetDemoSeedData/ },
  { name: 'generateMock', regex: /generateMock/ },
  { name: 'SPEAKING_PRESETS', regex: /SPEAKING_PRESETS/ },
  { name: '128+ mahasiswa', regex: /128\+\s*mahasiswa/i },
  { name: 'demo keyword', regex: /\bdemo\b/i },
];

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDE_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, results);
    } else if (entry.isFile()) {
      if (EXCLUDE_FILES.has(fullPath)) continue;
      if (EXT_ALLOW.has(path.extname(entry.name))) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

const files = walk(ROOT);
const violations = [];

for (const file of files) {
  const rel = path.relative(ROOT, file);
  if (rel.startsWith(`src${path.sep}__tests__`) || rel.startsWith(`supabase${path.sep}tests`)) continue;
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const { name, regex } of FORBIDDEN_PATTERNS) {
      if (regex.test(line)) {
        violations.push(`${rel}:${i + 1} [${name}] -> ${line.trim().slice(0, 120)}`);
      }
    }
  }
}

if (violations.length > 0) {
  console.error('Demo / fabricated claim check failed:');
  for (const v of violations) {
    console.error('  ' + v);
  }
  process.exit(1);
} else {
  console.log(`check:demo passed (${files.length} files scanned, 0 violations).`);
}
