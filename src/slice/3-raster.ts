import { access } from "node:fs/promises";
import sharp from "sharp";

import { CliError, type Raster, type Rgba } from "./9-types";

//---------------------------------------------------------------------------

export async function loadRaster(file: string): Promise<Raster> {
    try {
        await access(file);
    } catch {
        throw new CliError(`no such file: ${file}`);
    }

    const pipeline =
        sharp(file, { animated: true, pages: -1, limitInputPixels: false })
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
        throw new CliError(`could not read ${pages} pages from ${file} (got ${info.width}x${info.height}, ${data.length} bytes)`);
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

//---------------------------------------------------------------------------

export function pixelAt(rgba: Uint8Array, width: number, x: number, y: number): Rgba {
    const index = (y * width + x) * 4;
    return [rgba[index] ?? 0, rgba[index + 1] ?? 0, rgba[index + 2] ?? 0, rgba[index + 3] ?? 0];
}

export function crop(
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

export async function writePng(file: string, rgba: Uint8Array, width: number, height: number): Promise<void> {
    await sharp(Buffer.from(rgba), { raw: { width, height, channels: 4 } })
        .png()
        .toFile(file);
}
