export const USAGE = `slice.js - cut a sprite sheet into equal frames, then write a looping GIF, a clean atlas PNG
and a JSON atlas (TexturePacker "JSON Hash", which Phaser's load.atlas reads).

Usage: node dist/slice.js <sheet.png> <cols> <rows> [options]
  --fps N        playback speed for the GIF and the JSON meta (default 12)
  --frames N     use only the first N cells, in reading order (default cols x rows)
  --key COLOR    make this background colour transparent, e.g. white or "#ffffff" (default: keep it)
  --fuzz P       colour tolerance for --key and --align, in percent (default 8)
  --align        move every frame so the feet sit on one ground line (the median bottom edge)
  --center       with --align, also centre every frame on the median horizontal centre
  --name NAME    frame and file prefix (default: the sheet's file name)
  --out DIR      output folder (default: <sheet folder>/<name>_sprites)

Writes DIR/frames/NAME_00.png..., DIR/NAME.gif, DIR/NAME_atlas.png, DIR/NAME.json.
A multi-page GIF is laid out as one horizontal strip before it is sliced.
Needs Node.js 20+. From this repository: npm install && npm run build.
`;
