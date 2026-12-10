import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { CliError, type Options, type Rgba } from './9-types';
import { crop, loadRaster, pixelAt, writePng } from './3-raster';
import { alignFrames } from './4-align-fnames';
import { buildAtlas, atlasJson, frameFileName } from './5-atlas';
import { gifDelayCentiseconds, writeGif } from './6-gif';
import { keyColor, withinFuzz } from './7-color-key';

export async function sliceSheet(options: Options): Promise<void> {
    const sheet = await loadRaster(options.sheetPath);
    if (sheet.pageNote) {
        console.log(sheet.pageNote);
    }

    const cellWidth = Math.floor(sheet.width / options.cols);
    const cellHeight = Math.floor(sheet.height / options.rows);

    if (cellWidth < 1 || cellHeight < 1) {
        throw new CliError(`image ${sheet.width}x${sheet.height} is smaller than a ${options.cols}x${options.rows} grid`);
    }

    if (sheet.width % options.cols !== 0 || sheet.height % options.rows !== 0) {
        console.log(`note: ${sheet.width}x${sheet.height} does not split evenly into ${options.cols}x${options.rows}; cells are ${cellWidth}x${cellHeight}, the rest is dropped`);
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
        if (options.key) {
            keyColor(frame, options.key, options.fuzz);
        }
        frames.push(frame);
    }

    if (options.center && !options.align) {
        console.error('--center has no effect without --align');
    }
    if (options.align) {
        const keyed = options.key !== undefined || corner[3] === 0;
        alignFrames(frames, cellWidth, cellHeight, fill, options.center,
            (index, rgba) => {
                const alpha = rgba[index + 3] ?? 0;
                if (keyed) {
                    return alpha === 0;
                }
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
            }
        );
    }

    //-----------------------------------------------------------------------

    const framesDir = path.join(options.outDir, 'frames');
    await mkdir(framesDir, { recursive: true });
    const prefix = `${options.name}_`;
    const stale = (await readdir(framesDir)).filter((file) => file.startsWith(prefix) && file.endsWith('.png'));
    await Promise.all(
        stale.map(
            (file) => rm(path.join(framesDir, file))
        )
    );

    //-----------------------------------------------------------------------

    const delayCs = gifDelayCentiseconds(options.fps);
    const durationMs = delayCs * 10;
    const atlasWidth = options.cols * cellWidth;
    const atlasHeight = options.rows * cellHeight;
    const atlas = buildAtlas(frames, options.cols, options.rows, cellWidth, cellHeight, fill);
    const gif = writeGif(frames, cellWidth, cellHeight, durationMs);

    await Promise.all(
        frames.map(
            (frame, index) => writePng(path.join(framesDir, `${frameFileName(options.name, index)}.png`), frame, cellWidth, cellHeight),
        )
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

    //-----------------------------------------------------------------------

    const last = frameFileName(options.name, options.frameCount - 1);

    console.log(`sheet   ${options.sheetPath} (${sheet.width}x${sheet.height}) -> ${options.frameCount} frames of ${cellWidth}x${cellHeight}`);
    console.log(`frames  ${path.join(framesDir, `${frameFileName(options.name, 0)}.png`)} ... ${last}.png`);
    console.log(`gif     ${path.join(options.outDir, `${options.name}.gif`)} (${options.fps} fps, ${durationMs} ms per frame, loops forever)`);
    console.log(`atlas   ${path.join(options.outDir, `${options.name}_atlas.png`)} (${atlasWidth}x${atlasHeight}) + ${path.join(options.outDir, `${options.name}.json`)}`);
}
