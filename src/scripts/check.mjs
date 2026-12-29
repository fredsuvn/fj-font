import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import opentype from "opentype.js";
import * as fontkit from "fontkit";
import config from "../../font.config.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const baseName = config.outputs.baseName;
const distDir = path.join(root, config.directories.dist);
const glyphsDir = path.join(root, config.directories.glyphs);
const otfPath = path.join(distDir, `${baseName}.otf`);
const woffPath = path.join(distDir, `${baseName}.woff`);
const failures = [];
const glyphFileByChar = new Map(
  fs
    .readdirSync(glyphsDir)
    .flatMap((name) => {
      const match = /^(?:lower-([a-z])|upper-([A-Z]))\.svg$/.exec(name);
      return match ? [[match[1] ?? match[2], name]] : [];
    }),
);
const authoredChars = [...config.charset].filter((char) => glyphFileByChar.has(char));
const pendingChars = [...config.charset].filter((char) => !authoredChars.includes(char));

function check(condition, message) {
  if (!condition) failures.push(message);
}

function toArrayBuffer(buffer) {
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
}

function contourAreas(glyph) {
  const contours = [];
  let current = null;
  for (const command of glyph.path.commands) {
    if (command.type === "M") {
      if (current && current.length > 0) contours.push(current);
      current = [[command.x, command.y]];
    } else if (command.type === "L") {
      if (!current) return { contours, invalidCommand: "L before M" };
      current.push([command.x, command.y]);
    } else if (command.type === "Z") {
      if (current && current.length > 0) contours.push(current);
      current = null;
    } else {
      return { contours, invalidCommand: command.type };
    }
  }
  if (current && current.length > 0) contours.push(current);
  return {
    contours,
    invalidCommand: null,
    areas: contours.map((points) => {
      let sum = 0;
      for (let index = 0; index < points.length; index += 1) {
        const [x1, y1] = points[index];
        const [x2, y2] = points[(index + 1) % points.length];
        sum += x1 * y2 - x2 * y1;
      }
      return sum / 2;
    }),
  };
}

function verifyCmapAndOutlines(label, parsed) {
  check(parsed.unitsPerEm === config.unitsPerEm, `${label}: unitsPerEm is ${parsed.unitsPerEm}`);
  check(parsed.ascender === config.ascender, `${label}: ascender is ${parsed.ascender}`);
  check(parsed.descender === config.descender, `${label}: descender is ${parsed.descender}`);
  check(parsed.outlinesFormat === "cff", `${label}: expected CFF outlines, got ${parsed.outlinesFormat}`);
  check(parsed.glyphs.length === authoredChars.length + 2, `${label}: expected ${authoredChars.length + 2} glyphs, got ${parsed.glyphs.length}`);
  check(parsed.getEnglishName("fontFamily") === config.familyName, `${label}: family name mismatch`);
  check(parsed.getEnglishName("fontSubfamily") === config.styleName, `${label}: style name mismatch`);
  check(parsed.getEnglishName("postScriptName") === config.postScriptName, `${label}: PostScript name mismatch`);

  let expectedGlyphIndex = 2;
  for (const char of config.charset) {
    const glyphIndex = parsed.charToGlyphIndex(char);
    if (!authoredChars.includes(char)) {
      check(glyphIndex === 0, `${label}: '${char}' has no SVG master and must stay unmapped, but maps to glyph ${glyphIndex}`);
      continue;
    }
    check(glyphIndex === expectedGlyphIndex, `${label}: '${char}' maps to glyph ${glyphIndex}, expected ${expectedGlyphIndex}`);
    expectedGlyphIndex += 1;
    const glyph = parsed.charToGlyph(char);
    check(glyph.name === char, `${label}: glyph ${glyphIndex} should be named '${char}', got '${glyph.name}'`);
    check(glyph.advanceWidth === config.advanceWidth, `${label}: '${char}' advance is ${glyph.advanceWidth}`);
    check(glyph.path.commands.some((command) => command.type === "M"), `${label}: '${char}' has no outline`);

    const { contours, invalidCommand, areas } = contourAreas(glyph);
    check(invalidCommand === null, `${label}: '${char}' contains quadratic/cubic curve command ${invalidCommand}; expected straight-line contours`);
    check(contours.length > 0, `${label}: '${char}' has no contours`);
    check(areas.some((area) => area > 0), `${label}: '${char}' has no counter-clockwise outer contour`);
    for (const [contourIndex, points] of contours.entries()) {
      check(points.length >= 3, `${label}: '${char}' contour ${contourIndex} has fewer than 3 points`);
      for (const [x, y] of points) {
        check(Number.isInteger(x) && Number.isInteger(y), `${label}: '${char}' has a non-integer point (${x}, ${y})`);
        check(x >= 0 && x <= config.advanceWidth, `${label}: '${char}' point x=${x} lies outside the advance width`);
        check(y >= config.descender && y <= config.ascender, `${label}: '${char}' point y=${y} lies outside vertical metrics`);
      }
    }
    for (const [contourIndex, areaValue] of areas.entries()) {
      check(Math.abs(areaValue) > 0.5, `${label}: '${char}' contour ${contourIndex} is degenerate`);
      const isHole = contours.length > 1 && areas.some((other) => other > 0) && areaValue < 0;
      if (areaValue < 0) {
        check(isHole, `${label}: '${char}' has a clockwise contour without an outer contour`);
      }
    }
  }

  const space = parsed.charToGlyph(" ");
  check(space.index === 1, `${label}: space should be glyph 1, got ${space.index}`);
  check(space.advanceWidth === config.advanceWidth, `${label}: space advance is ${space.advanceWidth}`);
  check(space.path.commands.length === 0, `${label}: space should have an empty outline`);
  check(parsed.glyphs.get(0).name === ".notdef", `${label}: glyph 0 must be .notdef`);
  check(parsed.glyphs.get(0).path.commands.length === 0, `${label}: .notdef should have an empty outline`);

  const os2 = parsed.tables.os2;
  check(os2.usWeightClass === 400, `${label}: OS/2 weight class is ${os2.usWeightClass}`);
  check(os2.fsType === 0, `${label}: OS/2 fsType is ${os2.fsType}, expected installable embedding`);
  check(
    os2.sTypoAscender === config.ascender &&
      os2.sTypoDescender === config.descender &&
      os2.sTypoLineGap === config.lineGap,
    `${label}: OS/2 typographic metrics mismatch`,
  );
  check(parsed.tables.hhea.lineGap === config.lineGap, `${label}: hhea lineGap mismatch`);
  check(
    os2.sxHeight === Math.round(
      ((config.grid.baselineY - config.grid.height / 2) / config.grid.height) * config.unitsPerEm,
    ),
    `${label}: OS/2 sxHeight mismatch`,
  );
}

function verifyIndependentParser(label, bytes) {
  let font;
  try {
    font = fontkit.create(bytes);
  } catch (error) {
    failures.push(`${label}: fontkit failed to open the font: ${error.message}`);
    return;
  }
  check(font.postscriptName === config.postScriptName, `${label}: fontkit PostScript name mismatch`);
  check(font.unitsPerEm === config.unitsPerEm, `${label}: fontkit unitsPerEm mismatch`);
  check(font.ascent === config.ascender, `${label}: fontkit ascent mismatch`);
  check(font.descent === config.descender, `${label}: fontkit descent mismatch`);
  check(font.numGlyphs === authoredChars.length + 2, `${label}: fontkit glyph count mismatch`);

  for (const char of [...authoredChars, " "]) {
    const glyph = font.glyphForCodePoint(char.codePointAt(0));
    check(glyph.id > 0, `${label}: fontkit cannot map U+${char.codePointAt(0).toString(16).toUpperCase()}`);
    check(glyph.advanceWidth === config.advanceWidth, `${label}: fontkit advance mismatch for U+${char.codePointAt(0).toString(16).toUpperCase()}`);
  }
  for (const char of pendingChars) {
    const glyph = font.glyphForCodePoint(char.codePointAt(0));
    check(glyph.id === 0, `${label}: fontkit maps pending letter '${char}' to glyph ${glyph.id}`);
  }

  const sample = authoredChars.join(" ");
  const run = font.layout(sample);
  check(run.glyphs.length === sample.length, `${label}: fontkit shaped ${run.glyphs.length} glyphs for ${sample.length} characters`);
  check(run.glyphs.every((glyph) => glyph.id > 0), `${label}: fontkit shaped a character to .notdef`);
  check(run.positions.every((position) => position.xAdvance === config.advanceWidth && position.yAdvance === 0), `${label}: fontkit produced unexpected advances`);
}

function main() {
  if (!fs.existsSync(otfPath) || !fs.existsSync(woffPath)) {
    console.error("Missing build output. Run `pnpm build` first.");
    process.exitCode = 1;
    return;
  }

  const otfBytes = fs.readFileSync(otfPath);
  const woffBytes = fs.readFileSync(woffPath);
  let otfFont;
  let woffFont;
  try {
    otfFont = opentype.parse(toArrayBuffer(otfBytes));
    woffFont = opentype.parse(toArrayBuffer(woffBytes));
  } catch (error) {
    console.error(`opentype.js could not parse a built font: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  check(otfBytes.subarray(0, 4).toString("latin1") === "OTTO", "OTF: wrong sfnt signature");
  check(woffBytes.subarray(0, 4).toString("latin1") === "wOFF", "WOFF: wrong signature");
  check(woffBytes.subarray(4, 8).toString("latin1") === "OTTO", "WOFF: flavor must be OTTO (CFF outlines)");

  verifyCmapAndOutlines("OTF", otfFont);
  verifyCmapAndOutlines("WOFF", woffFont);
  verifyIndependentParser("OTF/fontkit", otfBytes);
  verifyIndependentParser("WOFF/fontkit", woffBytes);

  const otfNames = otfFont.names.windows;
  check(otfNames.fullName.en === config.fullName, "OTF: full name mismatch");
  check(otfNames.version.en === `Version ${config.version}`, "OTF: version name mismatch");
  check(otfFont.tables.os2.usWeightClass === 400, "OTF: weight class mismatch");

  if (failures.length > 0) {
    console.error(`Font check failed with ${failures.length} problem(s):`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exitCode = 1;
    return;
  }

  const letterPoints = authoredChars.reduce(
    (sum, char) => sum + otfFont.charToGlyph(char).path.commands.length - 1,
    0,
  );
  const authoredUppercase = authoredChars.filter((char) => char !== char.toLowerCase());
  const authoredLowercase = authoredChars.filter((char) => char === char.toLowerCase());
  const pendingUppercase = pendingChars.filter((char) => char !== char.toLowerCase());
  const pendingLowercase = pendingChars.filter((char) => char === char.toLowerCase());
  console.log("Font check passed.");
  console.log(`  OTF  ${path.relative(root, otfPath)}  ${otfBytes.length} bytes`);
  console.log(`  WOFF ${path.relative(root, woffPath)}  ${woffBytes.length} bytes`);
  console.log(
    `  ${authoredChars.length} authored letters (uppercase ${authoredUppercase.length}/26, lowercase ${authoredLowercase.length}/26) + space + .notdef, ${letterPoints} outline points`,
  );
  console.log(`  authored: ${authoredChars.join(" ") || "(none)"}`);
  if (pendingUppercase.length > 0) {
    console.log(`  uppercase intentionally absent: ${pendingUppercase.join(" ")}`);
  }
  if (pendingLowercase.length > 0) {
    console.log(`  lowercase intentionally absent: ${pendingLowercase.join(" ")}`);
  }
  console.log(`  advance ${config.advanceWidth}, unitsPerEm ${config.unitsPerEm}, ascender ${config.ascender}, descender ${config.descender}`);
  console.log("  opentype.js and fontkit both parsed and shaped the family.");
}

main();
