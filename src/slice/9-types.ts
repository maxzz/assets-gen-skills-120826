export type Rgba = [number, number, number, number];

export interface Raster {
    rgba: Uint8Array;
    width: number;
    height: number;
    pageNote?: string;
}

export interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Options {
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

export class CliError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'CliError';
    }
}
