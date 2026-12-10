import path from 'node:path';
import { parseArgs } from 'node:util';
import { parseColor } from './8-colors';
import { USAGE } from './h-usage';
import { CliError, type Options } from './9-types';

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

export function parseOptions(argv: string[]): Options {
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
