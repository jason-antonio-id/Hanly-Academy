import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.join(process.cwd(), 'dist');

if (!fs.existsSync(DIST_DIR)) {
  console.error('dist/ directory not found. Run npm run build first.');
  process.exit(1);
}

const SECRET_PATTERNS = [
  { name: 'SUPABASE_SERVICE_ROLE_KEY', regex: /SUPABASE_SERVICE_ROLE_KEY/ },
  { name: 'GEMINI_API_KEY', regex: /GEMINI_API_KEY/ },
  { name: 'TEACHER_INVITE_CODE', regex: /TEACHER_INVITE_CODE/ },
  { name: 'CRON_SECRET', regex: /CRON_SECRET/ },
  { name: 'RESEND_API_KEY', regex: /RESEND_API_KEY/ },
  { name: 'sb_secret_', regex: /sb_secret_[A-Za-z0-9_-]{8,}/ },
  { name: 'Google API key literal (AIza...)', regex: /AIza[0-9A-Za-z_-]{20,}/ },
];

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, results);
    else if (entry.isFile()) results.push(full);
  }
  return results;
}

const files = walk(DIST_DIR).filter((f) => /\.(js|mjs|css|html|json)$/i.test(f));
const hits = [];

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const rel = path.relative(process.cwd(), file);
  for (const { name, regex } of SECRET_PATTERNS) {
    if (regex.test(content)) {
      hits.push(`${rel}: matched ${name}`);
    }
  }
}

if (hits.length > 0) {
  console.error('Secret leak detected in dist/:');
  for (const h of hits) console.error('  ' + h);
  process.exit(1);
} else {
  console.log(`check:secrets passed (${files.length} built assets scanned, 0 leaks).`);
}
