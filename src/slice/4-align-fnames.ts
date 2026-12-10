import { type Box, type Rgba } from "./9-types";

export function alignFrames(frames: Uint8Array[], width: number, height: number, fill: Rgba, center: boolean, backgroundOf: (index: number, rgba: Uint8Array) => boolean): void {
    const bottoms: number[] = [];
    const centers: number[] = [];

    const boxes = frames.map(
        (frame) => {
            const box = contentBox(width, height, (index) => backgroundOf(index, frame));
            if (!box) {
                bottoms.push(height);
                centers.push(Math.floor(width / 2));
                return undefined;
            }
            bottoms.push(box.y + box.h);
            centers.push(box.x + Math.floor(box.w / 2));
            return box;
        }
    );

    const ground = median(bottoms);
    const midX = median(centers);

    frames.forEach(
        (frame, index) => {
            if (!boxes[index]) {
                return;
            }

            const dy = ground - (bottoms[index] ?? ground);
            const dx = center ? midX - (centers[index] ?? midX) : 0;
            if (dx === 0 && dy === 0) {
                return;
            }

            frames[index] = compositeShift(frame, width, height, dx, dy, fill);
            console.log(`frame ${index} moved by x ${dx}, y ${dy}`);
        }
    );

    console.log(`ground line at y=${ground} of each ${width}x${height} cell`);
}

//---------------------------------------------------------------------------

function contentBox(width: number, height: number, isBackground: (index: number) => boolean): Box | undefined {
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const index = (y * width + x) * 4;
            if (isBackground(index)) {
                continue;
            }

            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
        }
    }

    if (maxX < 0) {
        return undefined;
    }
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Lower median, matching `sort -n | awk '{ a[NR]=$1 } END { print a[int((NR+1)/2)] }'`. */
function median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const index = Math.floor((sorted.length + 1) / 2) - 1;
    return sorted[index] ?? 0;
}

function compositeShift(src: Uint8Array, width: number, height: number, dx: number, dy: number, background: Rgba): Uint8Array {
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
        if (nextY < 0 || nextY >= height) {
            continue;
        }

        for (let x = 0; x < width; x += 1) {
            const nextX = x + dx;
            if (nextX < 0 || nextX >= width) {
                continue;
            }
            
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
