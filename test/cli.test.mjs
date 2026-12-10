import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import gifenc from 'gifenc';

const { GIFEncoder, applyPalette, quantize } = gifenc;
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sliceJs = path.join(root, 'dist', 'slice.js');

function run(args) {
    return new Promise((resolve) => {
        const child = spawn(process.execPath, [sliceJs, ...args], { cwd: root, windowsHide: true });
        let stdout = '';
        let stderr = '';
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', (chunk) => {
            stdout += chunk;
        });
        child.stderr.on('data', (chunk) => {
            stderr += chunk;
        });
        child.on('close', (code) => resolve({ code, stdout, stderr }));
    });
}

function fillRect(rgba, width, x0, y0, x1, y1, r, g, b) {
    for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
            const index = (y * width + x) * 4;
            rgba[index] = r;
            rgba[index + 1] = g;
            rgba[index + 2] = b;
            rgba[index + 3] = 255;
        }
    }
}

async function writePng(file, width, height, paint) {
    const rgba = Buffer.alloc(width * height * 4, 255);
    paint?.(rgba, width);
    await sharp(rgba, { raw: { width, height, channels: 4 } }).png().toFile(file);
}

function redBox(rgba, width, height) {
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let gray = 0;
    let nearWhite = 0;
    let opaqueWhite = 0;
    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const index = (y * width + x) * 4;
            const r = rgba[index];
            const g = rgba[index + 1];
            const b = rgba[index + 2];
            const a = rgba[index + 3];
            if (r === 200 && g === 200 && b === 200 && a === 255) gray += 1;
            if (r === 250 && g === 250 && b === 250 && a !== 0) nearWhite += 1;
            if (r === 255 && g === 255 && b === 255 && a === 255) opaqueWhite += 1;
            if (a === 0 || r < 200 || g > 30 || b > 30) continue;
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
        }
    }
    const boxWidth = maxX - minX + 1;
    const boxHeight = maxY - minY + 1;
    return {
        bottom: minY + boxHeight,
        center: minX + Math.floor(boxWidth / 2),
        gray,
        nearWhite,
        opaqueWhite,
    };
}

async function raw(file) {
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
}

test('prints help and rejects bad arguments', { timeout: 20_000 }, async () => {
    const help = await run(['--help']);
    assert.equal(help.code, 0);
    assert.match(help.stdout, /Usage: node dist\/slice\.js/);

    const missing = await run([]);
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /Usage: node dist\/slice\.js/);

    const unknown = await run(['sheet.png', '4', '4', '--nope']);
    assert.equal(unknown.code, 1);
    assert.match(unknown.stderr, /--nope|unknown/i);

    const absent = await run(['missing-sheet.png', '4', '4']);
    assert.equal(absent.code, 1);
    assert.match(absent.stderr, /no such file/);
});

test('keys white, aligns feet, and centres frames', { timeout: 20_000 }, async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'slice-align-'));
    try {
        const sheet = path.join(dir, 'sheet.png');
        const out = path.join(dir, 'out');
        await writePng(sheet, 64, 64, (rgba, width) => {
            fillRect(rgba, width, 8, 16, 24, 32, 255, 0, 0);
            rgba[(20 * width + 16) * 4] = 200;
            rgba[(20 * width + 16) * 4 + 1] = 200;
            rgba[(20 * width + 16) * 4 + 2] = 200;
            rgba[(30 * width + 30) * 4] = 250;
            rgba[(30 * width + 30) * 4 + 1] = 250;
            rgba[(30 * width + 30) * 4 + 2] = 250;
            fillRect(rgba, width, 36, 4, 52, 20, 255, 0, 0);
            fillRect(rgba, width, 10, 40, 26, 56, 255, 0, 0);
            fillRect(rgba, width, 38, 46, 54, 62, 255, 0, 0);
        });

        const result = await run([sheet, '2', '2', '--key', 'white', '--align', '--center', '--name', 'hero', '--out', out]);
        assert.equal(result.code, 0, result.stderr);
        assert.match(result.stdout, /ground line at y=24 of each 32x32 cell/);
        assert.match(result.stdout, /frame 0 moved by x -2, y -8/);
        assert.match(result.stdout, /frame 1 moved by x 2, y 4/);
        assert.match(result.stdout, /frame 2 moved by x -4, y 0/);
        assert.match(result.stdout, /frame 3 moved by x 0, y -6/);

        const frames = [];
        for (let index = 0; index < 4; index += 1) {
            const image = await raw(path.join(out, 'frames', `hero_0${index}.png`));
            assert.equal(image.width, 32);
            assert.equal(image.height, 32);
            assert.equal(image.data[3], 0);
            const stats = redBox(image.data, 32, 32);
            assert.equal(stats.bottom, 24, `frame ${index} bottom`);
            assert.equal(stats.center, 14, `frame ${index} centre`);
            assert.equal(stats.nearWhite, 0);
            assert.equal(stats.opaqueWhite, 0);
            assert.equal(stats.gray, index === 0 ? 1 : 0);
            frames.push(image.data);
        }

        const atlas = await raw(path.join(out, 'hero_atlas.png'));
        assert.equal(atlas.width, 64);
        assert.equal(atlas.height, 64);
        const cell = Buffer.alloc(32 * 32 * 4);
        for (let y = 0; y < 32; y += 1) {
            const src = y * 64 * 4;
            atlas.data.copy(cell, y * 32 * 4, src, src + 32 * 4);
        }
        assert.deepEqual(cell, frames[0]);

        const json = JSON.parse(await readFile(path.join(out, 'hero.json'), 'utf8'));
        assert.deepEqual(Object.keys(json.frames), ['hero_00', 'hero_01', 'hero_02', 'hero_03']);
        assert.equal(json.frames.hero_00.frame.w, 32);
        assert.equal(json.frames.hero_00.duration, 80);
        assert.equal(json.frames.hero_00.rotated, false);
        assert.deepEqual(json.animations.hero, ['hero_00', 'hero_01', 'hero_02', 'hero_03']);
        assert.equal(json.meta.image, 'hero_atlas.png');
        assert.equal(json.meta.format, 'RGBA8888');
        assert.equal(json.meta.scale, '1');
        assert.deepEqual(json.meta.size, { w: 64, h: 64 });
        assert.deepEqual(json.meta.grid, { cols: 2, rows: 2, cellWidth: 32, cellHeight: 32 });
        assert.equal(json.meta.frameRate, 12);

        const gif = await sharp(path.join(out, 'hero.gif'), { animated: true, pages: -1 })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
        assert.equal(gif.info.pages, 4);
        assert.equal(gif.data[3], 0);
        const red = (16 * 32 + 14) * 4;
        assert.ok(gif.data[red] > 200);
        assert.equal(gif.data[red + 3], 255);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('limits frames and drops an uneven remainder', { timeout: 20_000 }, async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'slice-limit-'));
    try {
        const sheet = path.join(dir, 'sheet.png');
        const limited = path.join(dir, 'limited');
        const uneven = path.join(dir, 'uneven');
        await writePng(sheet, 64, 64);
        const limitedResult = await run([sheet, '2', '2', '--key', 'white', '--frames', '2', '--name', 'run', '--out', limited]);
        assert.equal(limitedResult.code, 0, limitedResult.stderr);
        assert.deepEqual(
            (await readdir(path.join(limited, 'frames'))).sort(),
            ['run_00.png', 'run_01.png'],
        );
        const limitedJson = JSON.parse(await readFile(path.join(limited, 'run.json'), 'utf8'));
        assert.equal(Object.keys(limitedJson.frames).length, 2);
        assert.deepEqual(limitedJson.meta.grid, { cols: 2, rows: 2, cellWidth: 32, cellHeight: 32 });
        const limitedAtlas = await raw(path.join(limited, 'run_atlas.png'));
        assert.equal(limitedAtlas.data[(32 * 64 + 0) * 4 + 3], 0);

        const wide = path.join(dir, 'wide.png');
        await writePng(wide, 10, 8);
        const unevenResult = await run([wide, '3', '2', '--fps', '10', '--name', 'wide', '--out', uneven]);
        assert.equal(unevenResult.code, 0, unevenResult.stderr);
        assert.match(unevenResult.stdout, /10x8 does not split evenly into 3x2; cells are 3x4, the rest is dropped/);
        const unevenJson = JSON.parse(await readFile(path.join(uneven, 'wide.json'), 'utf8'));
        assert.equal(Object.keys(unevenJson.frames).length, 6);
        assert.equal(unevenJson.frames.wide_00.duration, 100);
        assert.equal(unevenJson.meta.frameRate, 10);
        assert.deepEqual(unevenJson.meta.size, { w: 9, h: 8 });
        assert.deepEqual(unevenJson.meta.grid, { cols: 3, rows: 2, cellWidth: 3, cellHeight: 4 });
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('lays a multi-page GIF out as a horizontal strip', { timeout: 20_000 }, async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'slice-gif-'));
    try {
        const gifPath = path.join(dir, 'run.gif');
        const out = path.join(dir, 'out');
        const gif = GIFEncoder();
        for (const [index, color] of [
            [255, 0, 0],
            [0, 0, 255],
        ].entries()) {
            const rgba = new Uint8Array(4 * 4 * 4);
            for (let pixel = 0; pixel < rgba.length; pixel += 4) {
                rgba[pixel] = color[0];
                rgba[pixel + 1] = color[1];
                rgba[pixel + 2] = color[2];
                rgba[pixel + 3] = 255;
            }
            const palette = quantize(rgba, 8);
            gif.writeFrame(applyPalette(rgba, palette), 4, 4, {
                palette,
                delay: 100,
                dispose: 2,
                ...(index === 0 ? { repeat: 0 } : {}),
            });
        }
        gif.finish();
        await writeFile(gifPath, gif.bytes());

        const result = await run([gifPath, '2', '1', '--name', 'run', '--out', out]);
        assert.equal(result.code, 0, result.stderr);
        assert.match(result.stdout, /pages\s+2 laid out left to right as a 8x4 strip/);

        const red = await raw(path.join(out, 'frames', 'run_00.png'));
        const blue = await raw(path.join(out, 'frames', 'run_01.png'));
        assert.equal(red.width, 4);
        assert.equal(red.data[0], 255);
        assert.equal(red.data[2], 0);
        assert.equal(blue.data[2], 255);
        assert.equal(blue.data[0], 0);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});
