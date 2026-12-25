import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, 'pontocego-context.txt');

const ROOT_FILES = [
  'package.json',
  'index.html',
  'vite.config.ts',
  'tsconfig.json',
];

const INCLUDE_DIRS = ['src', 'scripts'];
const ALLOWED_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.css', '.html', '.json']);
const IGNORE_FILES = new Set(['package-lock.json']);

function walk(dir, list = []) {
  if (!fs.existsSync(dir)) return list;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, list);
    } else if (
      ALLOWED_EXTS.has(path.extname(entry.name)) &&
      !IGNORE_FILES.has(entry.name)
    ) {
      list.push(full);
    }
  }
  return list;
}

const files = [
  ...ROOT_FILES.map((f) => path.join(ROOT, f)).filter((f) => fs.existsSync(f)),
  ...INCLUDE_DIRS.flatMap((d) => walk(path.join(ROOT, d))),
];

const chunks = files.map((fullPath) => {
  const rel = path.relative(ROOT, fullPath).replace(/\\/g, '/');
  const content = fs.readFileSync(fullPath, 'utf8');
  return `================================================================================\nFILE: ${rel}\n================================================================================\n${content}\n`;
});

const output = chunks.join('\n');
fs.writeFileSync(OUT_FILE, output, 'utf8');

const sizeKB = (Buffer.byteLength(output, 'utf8') / 1024).toFixed(1);
console.log(`Gerado pontocego-context.txt (${files.length} arquivos, ${sizeKB} KB)`);