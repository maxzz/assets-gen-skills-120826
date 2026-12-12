# Game sprite sheets for Phaser and Godot

A 4×4 GPT Image sprite sheet becomes frames, a looping GIF, an atlas PNG, and a [TexturePacker JSON Hash](https://www.codeandweb.com/texturepacker/documentation/texture-atlas-formats#json-hash) file that Phaser's `load.atlas` reads. Godot uses the same atlas grid.

<p><img src="https://s3.varg.ai/files/194b94d0-58ff-4e8b-91de-4f1959d04013/file_1dadec5fbb07.webp" alt="A 4x4 sprite sheet of a cartoon knight beside the sliced run cycle." width="480"></p>

The sheet spec is the one @SSSS_CRYPTOMAN published for GPT Image (translated in [SKILL.md](./SKILL.md)). The slicer is a TypeScript port of the MIT-licensed `slice.sh` from [vargHQ/skills](https://github.com/vargHQ/skills) (`gpt-image-26-sprite-sheet`). It does not need bash or ImageMagick.

## Build

Node.js 20 or newer.

```bash
npm install
```

`npm install` builds `dist/slice.js` with Vite. After you edit `src/slice.ts`, run `npm run build`. `npm test` typechecks, rebuilds, and runs the slicer against generated sheets.

### Build an installable skill folder

```bash
pnpm run build:skill
pnpm dlx skills add ./skill-dist/gpt-image-26-sprite-sheet
```

`build:skill` first bumps the patch version (`scripts/bump-version.mjs` — updates `package.json` and `package-lock.json`, with no git commit or tag), then assembles `skill-dist/gpt-image-26-sprite-sheet/` — `SKILL.md`, the built `dist/slice.js`, `LICENSE`, and a minimal `package.json` with the `sharp` runtime dependency — separate from the Vite output in `dist/`. Anyone can install that folder with the skills CLI (`pnpm dlx skills add ...`, or `npx skills add ...`; add `-g` for all projects), then run `npm install` once inside the installed skill folder to fetch `sharp`. `skill-dist/` is gitignored, like `dist/`.

| Path | Role |
|---|---|
| `src/slice.ts` | Slicer source |
| `dist/slice.js` | Vite build. This is what you run. Not committed. |
| `SKILL.md` | Instructions for an agent that generates the sheet and then slices it |

Runtime dependency: [`sharp`](https://sharp.pixelplumbing.com/). [`gifenc`](https://github.com/mattdesl/gifenc) is bundled into `dist/slice.js`.

## Slice a sheet

```bash
node dist/slice.js knight_run.png 4 4
node dist/slice.js knight_run.png 4 4 --key white --align
node dist/slice.js knight_run.png 4 4 --frames 14 --fps 10
node dist/slice.js run.gif 9 1 --name run
```

| Option | Does |
|---|---|
| `--key COLOR` | Makes that background colour transparent (`white`, `#rrggbb`). Tolerance is `--fuzz` (default 8%). |
| `--align` | Moves each frame so the lowest drawn pixel sits on the median ground line. |
| `--center` | With `--align`, also centres each frame on the median horizontal centre. |
| `--fps N` | GIF speed and `meta.frameRate` (default 12). |
| `--frames N` | The first N cells, left to right, top to bottom. |
| `--name`, `--out` | File prefix and output folder. |

Output folder (default: next to the sheet, named `<name>_sprites`):

```text
frames/NAME_00.png …
NAME.gif
NAME_atlas.png
NAME.json
```

Use `--align` for idle, walk, and attack cycles. Leave it off for runs and jumps that include airborne frames: a frame in the air is pulled down onto the ground line.

A multi-page GIF is laid out left to right, one page per cell, and then sliced. Pass the page count as the column count and `1` as the row count.

## Use the atlas

Phaser 3:

```js
this.load.atlas('knight', 'knight_run_atlas.png', 'knight_run.json');
this.anims.create({
  key: 'run',
  frames: this.anims.generateFrameNames('knight', { prefix: 'knight_run_', start: 0, end: 15, zeroPad: 2 }),
  frameRate: 12,
  repeat: -1
});
this.add.sprite(400, 300, 'knight').play('run');
```

Godot 4 does not read the JSON. On an AnimatedSprite2D, use "Add frames from sprite sheet" on `NAME_atlas.png` and set Horizontal and Vertical from `meta.grid` (4 and 4).

## Push to GitHub

`dist/` and `node_modules/` are gitignored. Clone, then `npm install`, which builds `dist/`.

```bash
git add .
git commit -m "Add the TypeScript sprite-sheet slicer"
git remote add origin git@github.com:USER/gpt-image-26-sprite-sheet.git
git push -u origin HEAD
```

GitHub Actions runs `npm test` on push and pull request (`.github/workflows/ci.yml`).

## License

MIT. See [LICENSE](./LICENSE). The original skill and `slice.sh` are copyright vargHQ. The 4×4 prompt is credited to [@SSSS_CRYPTOMAN](https://x.com/SSSS_CRYPTOMAN/status/2097797456117539136).
