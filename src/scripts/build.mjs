import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import config from "../../font.config.mjs";
import { readSvgStrokes } from "./lib/svg.mjs";
import { strokesToFontContours } from "./lib/strokes.mjs";
import { buildOpenTypeFont } from "./lib/font.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const glyphsDir = path.join(root, config.directories.glyphs);
const distDir = path.join(root, config.directories.dist);
const baseName = config.outputs.baseName;
const charset = [...config.charset];
const LOWER_MASTER = /^lower-([a-z])\.svg$/;
const UPPER_MASTER = /^upper-([A-Z])\.svg$/;

function masterChar(name) {
  return LOWER_MASTER.exec(name)?.[1] ?? UPPER_MASTER.exec(name)?.[1] ?? null;
}

function formatPoints(count) {
  return `${count} ${count === 1 ? "point" : "points"}`;
}

function main() {
  const errors = [];
  const glyphRecords = [];
  const directoryEntries = fs.readdirSync(glyphsDir);
  const files = directoryEntries
    .filter((name) => masterChar(name) !== null)
    .sort();
  const available = new Map(files.map((name) => [masterChar(name), name]));
  const uppercase = charset.filter((char) => char !== char.toLowerCase());
  const lowercase = charset.filter((char) => char === char.toLowerCase());
  const missingUppercase = uppercase.filter((char) => !available.has(char));
  const missingLowercase = lowercase.filter((char) => !available.has(char));

  for (const name of files) {
    const char = masterChar(name);
    if (!charset.includes(char)) {
      errors.push(`${name}: "${char}" is not listed in config.charset`);
    }
  }

  const skipped = directoryEntries
    .filter(
      (name) =>
        name.toLowerCase().endsWith(".svg") &&
        !name.startsWith("_") &&
        masterChar(name) === null,
    )
    .sort();
  if (skipped.length > 0) {
    console.log(`Ignoring non-glyph SVGs: ${skipped.join(", ")}`);
  }

  for (const char of charset) {
    const file = available.get(char);
    if (!file) continue;
    const label = path.join(config.directories.glyphs, file);
    const expectedId = file.slice(0, -4);
    try {
      const svgText = fs.readFileSync(path.join(glyphsDir, file), "utf8");
      const strokes = readSvgStrokes(svgText, config, { label, expectedId });
      const result = strokesToFontContours(strokes, config);
      glyphRecords.push({
        char,
        file: label,
        advanceWidth: config.advanceWidth,
        ...result,
      });
    } catch (error) {
      errors.push(error.message);
    }
  }

  if (errors.length > 0) {
    console.error("Build failed:");
    for (const error of errors) console.error(`  - ${error}`);
    process.exitCode = 1;
    return;
  }

  const { font, openType, woff } = buildOpenTypeFont(config, glyphRecords);
  fs.mkdirSync(distDir, { recursive: true });
  const otfPath = path.join(distDir, `${baseName}.otf`);
  const woffPath = path.join(distDir, `${baseName}.woff`);
  fs.writeFileSync(otfPath, openType);
  fs.writeFileSync(woffPath, woff);

  console.log(`${font.names.windows.fontFamily.en} ${config.version}`);
  const authoredUppercase = glyphRecords.filter((record) => record.char !== record.char.toLowerCase());
  const authoredLowercase = glyphRecords.filter((record) => record.char === record.char.toLowerCase());
  console.log(
    `  authored letters: ${glyphRecords.length} of ${charset.length} (uppercase ${authoredUppercase.length}/${uppercase.length}, lowercase ${authoredLowercase.length}/${lowercase.length})`,
  );
  if (missingUppercase.length > 0) {
    console.log(`  uppercase with no source yet, left out of the font: ${missingUppercase.join(" ")}`);
  }
  if (missingLowercase.length > 0) {
    console.log(`  lowercase with no source yet, left out of the font: ${missingLowercase.join(" ")}`);
  }
  for (const record of glyphRecords) {
    const advance = record.advanceWidth;
    const left = record.bounds.xMin;
    const right = advance - record.bounds.xMax;
    console.log(
      `  ${record.char}  ${formatPoints(record.pointCount).padEnd(11)} ${record.contourCount} contours, ${record.holeCount} holes, bearings ${left}/${right}`,
    );
  }
  console.log(`  OTF:  ${path.relative(root, otfPath)} (${openType.length} bytes)`);
  console.log(`  WOFF: ${path.relative(root, woffPath)} (${woff.length} bytes)`);
}

main();
