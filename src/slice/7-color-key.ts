/**
 * ImageMagick `-fuzz P%` in RGB: the normalised mean of squared channel deltas
 * is compared with (P/100)^2. Equal colours are inside the tolerance.
 */
export function withinFuzz(
    r: number,
    g: number,
    b: number,
    keyR: number,
    keyG: number,
    keyB: number,
    fuzzPercent: number,
): boolean {
    if (fuzzPercent >= 100) {
        return true;
    }

    const dr = r - keyR;
    const dg = g - keyG;
    const db = b - keyB;
    if (fuzzPercent <= 0) {
        return dr === 0 && dg === 0 && db === 0;
    }

    const distance = (dr * dr + dg * dg + db * db) / (3 * 255 * 255);
    const fuzz = fuzzPercent / 100;
    return distance <= fuzz * fuzz;
}

export function keyColor(rgba: Uint8Array, key: [number, number, number], fuzz: number): void {
    for (let index = 0; index < rgba.length; index += 4) {
        const alpha = rgba[index + 3] ?? 0;
        
        if (alpha === 0) {
            continue;
        }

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
