import { GIFEncoder, applyPalette, quantize } from 'gifenc';

//---------------------------------------------------------------------------

/** GIF delay in 1/100 s, matching slice.sh: int(100/fps + 0.5), minimum 2. */
export function gifDelayCentiseconds(fps: number): number {
    return Math.max(2, Math.floor(100 / fps + 0.5));
}

//---------------------------------------------------------------------------

export function writeGif(frames: Uint8Array[], width: number, height: number, delayMs: number): Uint8Array {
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
        palette.forEach(
            (color, slot) => {
                if (color.length >= 4 && color[3] === 0) {
                    transparentSlots.add(slot);
                }
            }
        );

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
    frames.forEach(
        (frame, frameIndex) => {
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
        }
    );
    gif.finish();
    
    return gif.bytes();
}

function hasTransparency(frames: Uint8Array[]): boolean {
    return frames.some(
        (frame) => {
            for (let index = 3; index < frame.length; index += 4) {
                if ((frame[index] ?? 255) < 128) return true;
            }
            return false;
        }
    );
}
