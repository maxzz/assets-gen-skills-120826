import { type Rgba } from "./9-types";

//---------------------------------------------------------------------------

export function buildAtlas(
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

    frames.forEach(
        (frame, index) => {
            const col = index % cols;
            const row = Math.floor(index / cols);
            const originX = col * cellWidth;
            const originY = row * cellHeight;

            for (let y = 0; y < cellHeight; y += 1) {
                const srcStart = y * cellWidth * 4;
                const dstStart = ((originY + y) * atlasWidth + originX) * 4;
                atlas.set(frame.subarray(srcStart, srcStart + cellWidth * 4), dstStart);
            }
        }
    );
    return atlas;
}

//---------------------------------------------------------------------------

export function atlasJson(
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
                app: 'gpt-image-26-sprite-sheet src/slice.ts',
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

//---------------------------------------------------------------------------

export function frameFileName(name: string, index: number): string {
    return `${name}_${index.toString().padStart(2, '0')}`;
}
