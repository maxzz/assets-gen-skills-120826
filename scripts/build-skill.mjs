// Assemble the installable skill folder: skill-dist/<package name>/
// The caller (`pnpm run build:skill`) has already bumped the patch version
// before this runs, so the manifest below carries the new version.
// SKILL.md + the Vite-built slicer (dist/slice.js) + LICENSE + a minimal
// package.json carrying the `sharp` runtime dependency, so the folder is
// self-contained once installed. Anyone can then install it with the
// skills CLI, e.g.:
//   pnpm dlx skills add ./skill-dist/gpt-image-26-sprite-sheet
// Run via `pnpm run build:skill`, which bumps the version and builds
// dist/slice.js first.

import { access, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

const built = path.join(root, 'dist', 'slice.js');
try {
    await access(built);
} catch {
    console.error(`Missing ${path.relative(root, built)}. Run \`pnpm run build\` first (or use \`pnpm run build:skill\`).`);
    process.exit(1);
}

const skillDir = path.join(root, 'skill-dist', pkg.name);
await rm(skillDir, { recursive: true, force: true });
await mkdir(path.join(skillDir, 'dist'), { recursive: true });

await copyFile(path.join(root, 'LICENSE'), path.join(skillDir, 'LICENSE'));

// Copy SKILL.md with its frontmatter version synced to the (just bumped)
// package version, so the built skill never reports a stale version.
const skillMd = await readFile(path.join(root, 'SKILL.md'), 'utf8');
await writeFile(
  path.join(skillDir, 'SKILL.md'),
  skillMd.replace(/^(\s*version:\s*")[^"]+(")/m, `$1${pkg.version}$2`),
);
await copyFile(built, path.join(skillDir, 'dist', 'slice.js'));

// Minimal manifest for the installed skill: enough for `pnpm install` in the
// skill folder to fetch sharp, and for the folder to publish as-is.
const manifest = {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    license: pkg.license,
    type: 'module',
    engines: pkg.engines,
    bin: pkg.bin,
    files: ['dist', 'SKILL.md', 'LICENSE'],
    dependencies: { sharp: pkg.dependencies.sharp },
};
await writeFile(path.join(skillDir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);

const shown = path.relative(root, skillDir).replaceAll(path.sep, '/');

console.log('\n--------------------------------');
console.log(`Built skill folder: ${shown}/`);
console.log('Install it with:');
console.log(`  pnpm dlx skills add ./${shown}        (this project)`);
console.log(`  pnpm dlx skills add ./${shown} -g     (all projects)`);
console.log('Then run `pnpm install` once in the installed skill folder to fetch sharp.');
console.log('--------------------------------\n');
