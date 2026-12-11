/**
 * Cut a sprite sheet into equal frames, then write a looping GIF, a clean atlas
 * PNG, and a TexturePacker JSON Hash atlas (Phaser's load.atlas).
 *
 * Port of vargHQ/skills gpt-image-26-sprite-sheet scripts/slice.sh (MIT).
 * The 4×4 sheet spec in SKILL.md is credited to @SSSS_CRYPTOMAN.
 *
 * Usage: node dist/slice.js <sheet.png> <cols> <rows> [options]
 *   --fps N        playback speed for the GIF and the JSON meta (default 12)
 *   --frames N     use only the first N cells, in reading order (default cols x rows)
 *   --key COLOR    make this background colour transparent, e.g. white or "#ffffff"
 *   --fuzz P       colour tolerance for --key and --align, in percent (default 8)
 *   --align        move every frame so the feet sit on one ground line (the median bottom edge)
 *   --center       with --align, also centre every frame on the median horizontal centre
 *   --name NAME    frame and file prefix (default: the sheet's file name)
 *   --out DIR      output folder (default: <sheet folder>/<name>_sprites)
 *
 * Writes DIR/frames/NAME_00.png..., DIR/NAME.gif, DIR/NAME_atlas.png, DIR/NAME.json.
 * A multi-page image (a native GIF) is laid out as one horizontal strip first.
 */
import { parseOptions } from "./slice/1-options";
import { sliceSheet } from "./slice/2-pipeline";
import { CliError } from "./slice/9-types";

try {
  await sliceSheet(parseOptions(process.argv.slice(2)));
  process.exit(0);
} catch (error) {
  if (error instanceof CliError) {
    console.error(error.message);
  } else if (error instanceof Error) {
    console.error(error.stack ?? error.message);
  } else {
    console.error(String(error));
  }
  process.exit(1);
}
