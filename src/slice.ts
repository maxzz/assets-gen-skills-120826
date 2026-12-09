/**
 * Cut a sprite sheet into equal frames, then write a looping GIF, a clean atlas
 * PNG, and a TexturePacker JSON Hash atlas (Phaser's load.atlas).
 *
 * Port of vargHQ/skills gpt-image-sprite-sheet scripts/slice.sh (MIT).
 * The 4×4 sheet spec in SKILL.md is credited to @SSSS_CRYPTOMAN.
 *
 * Usage: node dist/slice.js <sheet.png> <cols> <rows> [options]
 *   --fps N        playback speed for the GIF and the JSON meta (default 12)
 *   --frames N     use only the first N cells, in reading order (default cols x rows)
 *   --key COLOR    make this background colour transparent, e.g. white or "#ffffff"
 *   --fuzz P       colour tolerance for --key and --align, in percent (default 8)
 *   --align        move every frame so the feet sit on one ground line (the median bottom edge)
 *   --center       with --align, also centre every frame on the median horizontal centre
 *   --name NAME    frame and file prefix (default: the sheet's file name)
 *   --out DIR      output folder (default: <sheet folder>/<name>_sprites)
 *
 * Writes DIR/frames/NAME_00.png..., DIR/NAME.gif, DIR/NAME_atlas.png, DIR/NAME.json.
 * A multi-page image (a native GIF) is laid out as one horizontal strip first.
 */
import { access, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import sharp from 'sharp';

type Rgba = [number, number, number, number];

interface Raster {
  rgba: Uint8Array;
  width: number;
  height: number;
  pageNote?: string;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Options {
  sheetPath: string;
  cols: number;
  rows: number;
  fps: number;
  frameCount: number;
  key?: [number, number, number];
  fuzz: number;
  align: boolean;
  center: boolean;
  name: string;
  outDir: string;
}

class CliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliError';
  }
}

const USAGE = `slice.js - cut a sprite sheet into equal frames, then write a looping GIF, a clean atlas PNG
and a JSON atlas (TexturePacker "JSON Hash", which Phaser's load.atlas reads).

Usage: node dist/slice.js <sheet.png> <cols> <rows> [options]
  --fps N        playback speed for the GIF and the JSON meta (default 12)
  --frames N     use only the first N cells, in reading order (default cols x rows)
  --key COLOR    make this background colour transparent, e.g. white or "#ffffff" (default: keep it)
  --fuzz P       colour tolerance for --key and --align, in percent (default 8)
  --align        move every frame so the feet sit on one ground line (the median bottom edge)
  --center       with --align, also centre every frame on the median horizontal centre
  --name NAME    frame and file prefix (default: the sheet's file name)
  --out DIR      output folder (default: <sheet folder>/<name>_sprites)

Writes DIR/frames/NAME_00.png..., DIR/NAME.gif, DIR/NAME_atlas.png, DIR/NAME.json.
A multi-page GIF is laid out as one horizontal strip before it is sliced.
Needs Node.js 20+. From this repository: npm install && npm run build.
`;

const NAMED_COLORS: Record<string, [number, number, number]> = {
  white: [255, 255, 255],
  black: [0, 0, 0],
  red: [255, 0, 0],
  green: [0, 128, 0],
  lime: [0, 255, 0],
  blue: [0, 0, 255],
  yellow: [255, 255, 0],
  cyan: [0, 255, 255],
  aqua: [0, 255, 255],
  magenta: [255, 0, 255],
  fuchsia: [255, 0, 255],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  orange: [255, 165, 0],
  purple: [128, 0, 128],
  silver: [192, 192, 192],
  maroon: [128, 0, 0],
  navy: [0, 0, 128],
  teal: [0, 128, 128],
  olive: [128, 128, 0],
};

function frameFileName(name: string, index: number): string {
  return `${name}_${index.toString().padStart(2, '0')}`;
}

function positiveInt(label: string, value: string): number {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new CliError(`${label} must be a whole number above 0`);
  }
  return Number(value);
}

function parseFuzz(value: string): number {
  if (!/^\d+(\.\d+)?$/.test(value)) {
    throw new CliError('--fuzz must be a number from 0 to 100');
  }
  const fuzz = Number(value);
  if (fuzz > 100) throw new CliError('--fuzz must be a number from 0 to 100');
  return fuzz;
}

function parseColor(input: string): [number, number, number] {
  const text = input.trim().toLowerCase();
  const named = NAMED_COLORS[text];
  if (named) return named;

  const hex = text.startsWith('#') ? text.slice(1) : text;
  if (/^[0-9a-f]{3}$/.test(hex)) {
    const r = hex[0] ?? '0';
    const g = hex[1] ?? '0';
    const b = hex[2] ?? '0';
    return [Number.parseInt(r + r, 16), Number.parseInt(g + g, 16), Number.parseInt(b + b, 16)];
  }
  if (/^[0-9a-f]{6}$/.test(hex)) {
    return [
      Number.parseInt(hex.slice(0, 2), 16),
      Number.parseInt(hex.slice(2, 4), 16),
      Number.parseInt(hex.slice(4, 6), 16),
    ];
  }

  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(text);
  if (rgb) {
    const channels = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    if (channels.every((channel) => channel <= 255)) {
      return [channels[0] ?? 0, channels[1] ?? 0, channels[2] ?? 0];
    }
  }

  throw new CliError(`unknown --key colour: ${input} (use a name such as white, or #rrggbb)`);
}

function parseOptions(argv: string[]): Options {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    process.exit(0);
  }

  let values: {
    fps?: string;
    frames?: string;
    key?: string;
    fuzz: string;
    align: boolean;
    center: boolean;
    name?: string;
    out?: string;
  };
  let positionals: string[];
  try {
    const parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        fps: { type: 'string' },
        frames: { type: 'string' },
        key: { type: 'string' },
        fuzz: { type: 'string', default: '8' },
        align: { type: 'boolean', default: false },
        center: { type: 'boolean', default: false },
        name: { type: 'string' },
        out: { type: 'string' },
      },
    });
    values = parsed.values;
    positionals = parsed.positionals;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(`${message}\n\n${USAGE}`);
  }

  const sheetArg = positionals[0];
  const colsArg = positionals[1];
  const rowsArg = positionals[2];
  if (!sheetArg || !colsArg || !rowsArg) throw new CliError(USAGE);
  const extra = positionals[3];
  if (extra) throw new CliError(`unexpected argument: ${extra}\n\n${USAGE}`);

  const cols = positiveInt('cols', colsArg);
  const rows = positiveInt('rows', rowsArg);
  const fps = positiveInt('--fps', values.fps ?? '12');
  const fuzz = parseFuzz(values.fuzz);
  const total = cols * rows;
  const frameCount = values.frames ? positiveInt('--frames', values.frames) : total;
  if (frameCount > total) throw new CliError(`--frames must be 1..${total}`);

  const sheetPath = path.resolve(sheetArg);
  const name = (values.name ?? path.basename(sheetPath, path.extname(sheetPath))).trim();
  if (!name || /[\\/]|\.\.|[\u0000-\u001f]/.test(name)) {
    throw new CliError('--name must be a file prefix, not a path');
  }

  return {
    sheetPath,
    cols,
    rows,
    fps,
    frameCount,
    ...(values.key ? { key: parseColor(values.key) } : {}),
    fuzz,
    align: values.align,
    center: values.center,
    name,
    outDir: path.resolve(values.out ?? path.join(path.dirname(sheetPath), `${name}_sprites`)),
  };
}

/**
 * ImageMagick `-fuzz P%` in RGB: the normalised mean of squared channel deltas
 * is compared with (P/100)^2. Equal colours are inside the tolerance.
 */
function withinFuzz(
  r: number,
  g: number,
  b: number,
  keyR: number,
  keyG: number,
  keyB: number,
  fuzzPercent: number,
): boolean {
  if (fuzzPercent >= 100) return true;
  const dr = r - keyR;
  const dg = g - keyG;
  const db = b - keyB;
  if (fuzzPercent <= 0) return dr === 0 && dg === 0 && db === 0;
  const distance = (dr * dr + dg * dg + db * db) / (3 * 255 * 255);
  const fuzz = fuzzPercent / 100;
  return distance <= fuzz * fuzz;
}

function pixelAt(rgba: Uint8Array, width: number, x: number, y: number): Rgba {
  const index = (y * width + x) * 4;
  return [rgba[index] ?? 0, rgba[index + 1] ?? 0, rgba[index + 2] ?? 0, rgba[index + 3] ?? 0];
}

async function loadRaster(file: string): Promise<Raster> {
  try {
    await access(file);
  } catch {
    throw new CliError(`no such file: ${file}`);
  }

  const pipeline = sharp(file, { animated: true, pages: -1, limitInputPixels: false })
    .toColorspace('srgb')
    .ensureAlpha();
  const { data, info } = await pipeline.raw().toBuffer({ resolveWithObject: true });
  const pages = info.pages ?? 1;
  const pageWidth = info.width;
  const pageHeight = info.pageHeight && info.pageHeight > 0 ? info.pageHeight : info.height;

  if (pages <= 1) {
    return { rgba: new Uint8Array(data), width: pageWidth, height: info.height };
  }

  if (pageWidth * pageHeight * pages * 4 !== data.length) {
    throw new CliError(
      `could not read ${pages} pages from ${file} (got ${info.width}x${info.height}, ${data.length} bytes)`,
    );
  }

  const stripWidth = pageWidth * pages;
  const strip = new Uint8Array(stripWidth * pageHeight * 4);
  for (let page = 0; page < pages; page += 1) {
    for (let y = 0; y < pageHeight; y += 1) {
      const src = (page * pageHeight + y) * pageWidth * 4;
      const dst = (y * stripWidth + page * pageWidth) * 4;
      strip.set(data.subarray(src, src + pageWidth * 4), dst);
    }
  }

  return {
    rgba: strip,
    width: stripWidth,
    height: pageHeight,
    pageNote: `pages   ${pages} laid out left to right as a ${stripWidth}x${pageHeight} strip`,
  };
}

function crop(
  src: Uint8Array,
  sourceWidth: number,
  x: number,
  y: number,
  width: number,
  height: number,
): Uint8Array {
  const dst = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const srcStart = ((y + row) * sourceWidth + x) * 4;
    dst.set(src.subarray(srcStart, srcStart + width * 4), row * width * 4);
  }
  return dst;
}

function keyColor(rgba: Uint8Array, key: [number, number, number], fuzz: number): void {
  for (let index = 0; index < rgba.length; index += 4) {
    const alpha = rgba[index + 3] ?? 0;
    if (alpha === 0) continue;
    if (
      withinFuzz(
        rgba[index] ?? 0,
        rgba[index + 1] ?? 0,
        rgba[index + 2] ?? 0,
        key[0],
        key[1],
        key[2],
        fuzz,
      )
    ) {
      rgba[index + 3] = 0;
    }
  }
}

function contentBox(
  width: number,
  height: number,
  isBackground: (index: number) => boolean,
): Box | undefined {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      if (isBackground(index)) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return undefined;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Lower median, matching `sort -n | awk '{ a[NR]=$1 } END { print a[int((NR+1)/2)] }'`. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.floor((sorted.length + 1) / 2) - 1;
  return sorted[index] ?? 0;
}

function compositeShift(
  src: Uint8Array,
  width: number,
  height: number,
  dx: number,
  dy: number,
  background: Rgba,
): Uint8Array {
  const dst = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const offset = pixel * 4;
    dst[offset] = background[0];
    dst[offset + 1] = background[1];
    dst[offset + 2] = background[2];
    dst[offset + 3] = background[3];
  }
  for (let y = 0; y < height; y += 1) {
    const nextY = y + dy;
    if (nextY < 0 || nextY >= height) continue;
    for (let x = 0; x < width; x += 1) {
      const nextX = x + dx;
      if (nextX < 0 || nextX >= width) continue;
      const srcOffset = (y * width + x) * 4;
      const dstOffset = (nextY * width + nextX) * 4;
      dst[dstOffset] = src[srcOffset] ?? 0;
      dst[dstOffset + 1] = src[srcOffset + 1] ?? 0;
      dst[dstOffset + 2] = src[srcOffset + 2] ?? 0;
      dst[dstOffset + 3] = src[srcOffset + 3] ?? 0;
    }
  }
  return dst;
}

function alignFrames(
  frames: Uint8Array[],
  width: number,
  height: number,
  fill: Rgba,
  center: boolean,
  backgroundOf: (index: number, rgba: Uint8Array) => boolean,
): void {
  const bottoms: number[] = [];
  const centers: number[] = [];
  const boxes = frames.map((frame) => {
    const box = contentBox(width, height, (index) => backgroundOf(index, frame));
    if (!box) {
      bottoms.push(height);
      centers.push(Math.floor(width / 2));
      return undefined;
    }
    bottoms.push(box.y + box.h);
    centers.push(box.x + Math.floor(box.w / 2));
    return box;
  });

  const ground = median(bottoms);
  const midX = median(centers);
  frames.forEach((frame, index) => {
    if (!boxes[index]) return;
    const dy = ground - (bottoms[index] ?? ground);
    const dx = center ? midX - (centers[index] ?? midX) : 0;
    if (dx === 0 && dy === 0) return;
    frames[index] = compositeShift(frame, width, height, dx, dy, fill);
    console.log(`frame ${index} moved by x ${dx}, y ${dy}`);
  });
  console.log(`ground line at y=${ground} of each ${width}x${height} cell`);
}

/** GIF delay in 1/100 s, matching slice.sh: int(100/fps + 0.5), minimum 2. */
function gifDelayCentiseconds(fps: number): number {
  return Math.max(2, Math.floor(100 / fps + 0.5));
}

function hasTransparency(frames: Uint8Array[]): boolean {
  return frames.some((frame) => {
    for (let index = 3; index < frame.length; index += 4) {
      if ((frame[index] ?? 255) < 128) return true;
    }
    return false;
  });
}

function writeGif(frames: Uint8Array[], width: number, height: number, delayMs: number): Uint8Array {
  const transparent = hasTransparency(frames);
  const format = transparent ? 'rgba4444' : 'rgb565';
  const packed = new Uint8Array(frames.reduce((sum, frame) => sum + frame.length, 0));
  let offset = 0;
  for (const frame of frames) {
    packed.set(frame, offset);
    offset += frame.length;
  }

  const palette = transparent
    ? quantize(packed, 256, {
        format: 'rgba4444',
        oneBitAlpha: 127,
        clearAlpha: true,
        clearAlphaThreshold: 127,
      })
    : quantize(packed, 256, { format: 'rgb565' });

  const transparentSlots = new Set<number>();
  if (transparent) {
    palette.forEach((color, slot) => {
      if (color.length >= 4 && color[3] === 0) transparentSlots.add(slot);
    });
    if (transparentSlots.size === 0) {
      if (palette.length < 256) {
        transparentSlots.add(palette.length);
        palette.push([0, 0, 0, 0]);
      } else {
        palette[0] = [0, 0, 0, 0];
        transparentSlots.add(0);
      }
    }
  }
  const transparentIndex = transparent ? Math.min(...transparentSlots) : 0;
  const rgbPalette = palette.map((color) => [color[0] ?? 0, color[1] ?? 0, color[2] ?? 0]);

  const gif = GIFEncoder();
  frames.forEach((frame, frameIndex) => {
    const index = applyPalette(frame, palette, format);
    if (transparent) {
      for (let pixel = 0, byte = 0; pixel < index.length; pixel += 1, byte += 4) {
        if ((frame[byte + 3] ?? 255) < 128 || transparentSlots.has(index[pixel] ?? -1)) {
          index[pixel] = transparentIndex;
        }
      }
    }
    gif.writeFrame(index, width, height, {
      palette: rgbPalette,
      delay: delayMs,
      dispose: transparent ? 2 : 1,
      ...(transparent ? { transparent: true, transparentIndex } : {}),
      ...(frameIndex === 0 ? { repeat: 0 } : {}),
    });
  });
  gif.finish();
  return gif.bytes();
}

function buildAtlas(
  frames: Uint8Array[],
  cols: number,
  rows: number,
  cellWidth: number,
  cellHeight: number,
  fill: Rgba,
): Uint8Array {
  const atlasWidth = cols * cellWidth;
  const atlasHeight = rows * cellHeight;
  const atlas = new Uint8Array(atlasWidth * atlasHeight * 4);
  for (let pixel = 0; pixel < atlasWidth * atlasHeight; pixel += 1) {
    const offset = pixel * 4;
    atlas[offset] = fill[0];
    atlas[offset + 1] = fill[1];
    atlas[offset + 2] = fill[2];
    atlas[offset + 3] = fill[3];
  }
  frames.forEach((frame, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const originX = col * cellWidth;
    const originY = row * cellHeight;
    for (let y = 0; y < cellHeight; y += 1) {
      const srcStart = y * cellWidth * 4;
      const dstStart = ((originY + y) * atlasWidth + originX) * 4;
      atlas.set(frame.subarray(srcStart, srcStart + cellWidth * 4), dstStart);
    }
  });
  return atlas;
}

function atlasJson(
  name: string,
  frameCount: number,
  cols: number,
  rows: number,
  cellWidth: number,
  cellHeight: number,
  atlasWidth: number,
  atlasHeight: number,
  fps: number,
  durationMs: number,
): string {
  const frames: Record<string, unknown> = {};
  const order: string[] = [];
  for (let index = 0; index < frameCount; index += 1) {
    const id = frameFileName(name, index);
    order.push(id);
    frames[id] = {
      frame: {
        x: (index % cols) * cellWidth,
        y: Math.floor(index / cols) * cellHeight,
        w: cellWidth,
        h: cellHeight,
      },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: cellWidth, h: cellHeight },
      sourceSize: { w: cellWidth, h: cellHeight },
      duration: durationMs,
    };
  }

  return `${JSON.stringify(
    {
      frames,
      animations: { [name]: order },
      meta: {
        app: 'gpt-image-sprite-sheet src/slice.ts',
        version: '1.0',
        image: `${name}_atlas.png`,
        format: 'RGBA8888',
        size: { w: atlasWidth, h: atlasHeight },
        scale: '1',
        grid: { cols, rows, cellWidth, cellHeight },
        frameRate: fps,
      },
    },
    null,
    2,
  )}\n`;
}

async function writePng(file: string, rgba: Uint8Array, width: number, height: number): Promise<void> {
  await sharp(Buffer.from(rgba), { raw: { width, height, channels: 4 } })
    .png()
    .toFile(file);
}

async function sliceSheet(options: Options): Promise<void> {
  const sheet = await loadRaster(options.sheetPath);
  if (sheet.pageNote) console.log(sheet.pageNote);

  const cellWidth = Math.floor(sheet.width / options.cols);
  const cellHeight = Math.floor(sheet.height / options.rows);
  if (cellWidth < 1 || cellHeight < 1) {
    throw new CliError(
      `image ${sheet.width}x${sheet.height} is smaller than a ${options.cols}x${options.rows} grid`,
    );
  }
  if (sheet.width % options.cols !== 0 || sheet.height % options.rows !== 0) {
    console.log(
      `note: ${sheet.width}x${sheet.height} does not split evenly into ${options.cols}x${options.rows}; cells are ${cellWidth}x${cellHeight}, the rest is dropped`,
    );
  }

  const corner = pixelAt(sheet.rgba, sheet.width, 0, 0);
  const fill: Rgba = options.key ? [0, 0, 0, 0] : corner;
  const frames: Uint8Array[] = [];
  for (let index = 0; index < options.frameCount; index += 1) {
    const frame = crop(
      sheet.rgba,
      sheet.width,
      (index % options.cols) * cellWidth,
      Math.floor(index / options.cols) * cellHeight,
      cellWidth,
      cellHeight,
    );
    if (options.key) keyColor(frame, options.key, options.fuzz);
    frames.push(frame);
  }

  if (options.center && !options.align) {
    console.error('--center has no effect without --align');
  }
  if (options.align) {
    const keyed = options.key !== undefined || corner[3] === 0;
    alignFrames(frames, cellWidth, cellHeight, fill, options.center, (index, rgba) => {
      const alpha = rgba[index + 3] ?? 0;
      if (keyed) return alpha === 0;
      return (
        alpha === 0 ||
        withinFuzz(
          rgba[index] ?? 0,
          rgba[index + 1] ?? 0,
          rgba[index + 2] ?? 0,
          corner[0],
          corner[1],
          corner[2],
          options.fuzz,
        )
      );
    });
  }

  const framesDir = path.join(options.outDir, 'frames');
  await mkdir(framesDir, { recursive: true });
  const prefix = `${options.name}_`;
  const stale = (await readdir(framesDir)).filter((file) => file.startsWith(prefix) && file.endsWith('.png'));
  await Promise.all(stale.map((file) => rm(path.join(framesDir, file))));

  const delayCs = gifDelayCentiseconds(options.fps);
  const durationMs = delayCs * 10;
  const atlasWidth = options.cols * cellWidth;
  const atlasHeight = options.rows * cellHeight;
  const atlas = buildAtlas(frames, options.cols, options.rows, cellWidth, cellHeight, fill);
  const gif = writeGif(frames, cellWidth, cellHeight, durationMs);

  await Promise.all(
    frames.map((frame, index) =>
      writePng(path.join(framesDir, `${frameFileName(options.name, index)}.png`), frame, cellWidth, cellHeight),
    ),
  );
  await writeFile(path.join(options.outDir, `${options.name}.gif`), gif);
  await writePng(path.join(options.outDir, `${options.name}_atlas.png`), atlas, atlasWidth, atlasHeight);
  await writeFile(
    path.join(options.outDir, `${options.name}.json`),
    atlasJson(
      options.name,
      options.frameCount,
      options.cols,
      options.rows,
      cellWidth,
      cellHeight,
      atlasWidth,
      atlasHeight,
      options.fps,
      durationMs,
    ),
  );

  const last = frameFileName(options.name, options.frameCount - 1);
  console.log(
    `sheet   ${options.sheetPath} (${sheet.width}x${sheet.height}) -> ${options.frameCount} frames of ${cellWidth}x${cellHeight}`,
  );
  console.log(`frames  ${path.join(framesDir, `${frameFileName(options.name, 0)}.png`)} ... ${last}.png`);
  console.log(
    `gif     ${path.join(options.outDir, `${options.name}.gif`)} (${options.fps} fps, ${durationMs} ms per frame, loops forever)`,
  );
  console.log(
    `atlas   ${path.join(options.outDir, `${options.name}_atlas.png`)} (${atlasWidth}x${atlasHeight}) + ${path.join(options.outDir, `${options.name}.json`)}`,
  );
}

try {
  await sliceSheet(parseOptions(process.argv.slice(2)));
  process.exit(0);
} catch (error) {
  if (error instanceof CliError) {
    console.error(error.message);
  } else if (error instanceof Error) {
    console.error(error.stack ?? error.message);
  } else {
    console.error(String(error));
  }
  process.exit(1);
}
