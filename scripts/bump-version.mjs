// Bump the patch version in package.json (and package-lock.json, when
// present) before the skill is built. Pure Node on purpose: the previous
// `pnpm version patch` shells out to `npm version`, which warns about
// pnpm's env config (npm warn Unknown env config ...) and may break when
// npm drops those keys. No git commit or tag is created.
import { access, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Re-serialise with the file's own indentation so the diff stays one line.
function indentOf(raw) {
  return raw.match(/\n( +)\S/)?.[1] ?? 2;
}

async function readJson(file) {
  const raw = await readFile(file, 'utf8');
  return { raw, data: JSON.parse(raw), indent: indentOf(raw) };
}

const pkgFile = path.join(root, 'package.json');
const pkg = await readJson(pkgFile);

const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.data.version ?? '');
if (!match) {
  console.error(`Refusing to bump non-semver version "${pkg.data.version}" in package.json.`);
  process.exit(1);
}
const next = `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
const current = pkg.data.version;
pkg.data.version = next;
await writeFile(pkgFile, `${JSON.stringify(pkg.data, null, pkg.indent)}\n`);

const lockFile = path.join(root, 'package-lock.json');
try {
  await access(lockFile);
  const lock = await readJson(lockFile);
  lock.data.version = next;
  if (lock.data.packages?.['']) lock.data.packages[''].version = next;
  await writeFile(lockFile, `${JSON.stringify(lock.data, null, lock.indent)}\n`);
} catch {
  // No package-lock.json in this checkout; package.json alone is updated.
}

console.log(`Bumped package version: ${current} -> ${next}`);
