import { CliError } from './9-types';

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

export function parseColor(input: string): [number, number, number] {
    const text = input.trim().toLowerCase();
    const named = NAMED_COLORS[text];
    if (named) {
        return named;
    }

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
