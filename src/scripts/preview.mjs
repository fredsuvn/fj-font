import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import opentype from "opentype.js";
import config from "../../font.config.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const baseName = config.outputs.baseName;
const distDir = path.join(root, config.directories.dist);
const otfPath = path.join(distDir, `${baseName}.otf`);
const woffPath = path.join(distDir, `${baseName}.woff`);
const templatePath = path.join(root, "src", "scripts", "templates", "preview.html");

const INK = "#f3eee2";
const INK_SOFT = "#c7beae";
const MUTED = "#9b9384";
const ACCENT = "#ffb13b";
const LINE = "#3d3933";
const GRID_COLUMNS = 13;
const SYSTEM_FONT = "Arial, Helvetica, sans-serif";

function toArrayBuffer(buffer) {
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function padCount(value) {
  return String(value).padStart(2, "0");
}

function plural(count, singular, pluralForm = `${singular}s`) {
  return count === 1 ? singular : pluralForm;
}

function glyphGroups(font) {
  const charset = [...config.charset];
  const uppercase = charset.filter((char) => char !== char.toLowerCase());
  const lowercase = charset.filter((char) => char === char.toLowerCase());
  const drawn = charset.filter((char) => font.charToGlyphIndex(char) > 0);
  return {
    charset,
    uppercase,
    lowercase,
    drawn,
    pending: charset.filter((char) => font.charToGlyphIndex(char) === 0),
    drawnUppercase: uppercase.filter((char) => drawn.includes(char)),
    drawnLowercase: lowercase.filter((char) => drawn.includes(char)),
    pendingUppercase: uppercase.filter((char) => !drawn.includes(char)),
    pendingLowercase: lowercase.filter((char) => !drawn.includes(char)),
  };
}

function displayPath(font, text, x, y, size, fill) {
  for (const char of text) {
    if (font.charToGlyphIndex(char) === 0) {
      throw new Error(`Preview tried to draw a letter that is not in the font: "${char}"`);
    }
  }
  const path = font.getPath(text, x, y, size, { kerning: false }).toPathData(2);
  return `<path d="${path}" fill="${fill}"/>`;
}

function label(text, x, y, options = {}) {
  const {
    size = 11,
    fill = MUTED,
    anchor = "start",
    weight = 600,
    spacing = 1.6,
    family = SYSTEM_FONT,
  } = options;
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="${family}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}" text-anchor="${anchor}">${escapeXml(text)}</text>`;
}

function createSpecimenSvg(font) {
  const groups = glyphGroups(font);
  const W = 1600;
  const H = 1400;
  const margin = 88;
  const gridSize = 96;
  const cellWidth = (gridSize * config.advanceWidth) / config.unitsPerEm;
  const gridX = (W - GRID_COLUMNS * cellWidth) / 2;
  const heroText = groups.drawn.join("");
  const heroSize = Math.min(
    272,
    (W - margin * 2) /
      (Math.max(heroText.length, 1) * (config.advanceWidth / config.unitsPerEm)),
  );
  const parts = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" shape-rendering="geometricPrecision">`,
    "<title>FJ Font — small seal script-inspired English typeface (work in progress)</title>",
    "<desc>Uppercase and lowercase letters are separate character sets; only authored SVG masters are drawn.</desc>",
    `<defs>
      <linearGradient id="page" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#211f1c"/>
        <stop offset="0.58" stop-color="#1b1a18"/>
        <stop offset="1" stop-color="#171615"/>
      </linearGradient>
      <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="280" cy="90" r="760">
        <stop offset="0" stop-color="${ACCENT}" stop-opacity="0.11"/>
        <stop offset="0.55" stop-color="${ACCENT}" stop-opacity="0.03"/>
        <stop offset="1" stop-color="${ACCENT}" stop-opacity="0"/>
      </radialGradient>
    </defs>`,
    `<rect width="${W}" height="${H}" fill="url(#page)"/>`,
    `<ellipse cx="350" cy="140" rx="800" ry="560" fill="url(#glow)"/>`,
    `<rect x="${margin}" y="56" width="12" height="12" fill="${ACCENT}"/>`,
    label(`WORK IN PROGRESS / ${padCount(groups.drawn.length)} OF ${groups.charset.length}`, margin + 28, 68, {
      fill: ACCENT,
    }),
    label(`FJ FONT / REGULAR / ${config.version}`, W - margin, 68, { anchor: "end" }),
  );

  if (heroText.length > 0) {
    parts.push(displayPath(font, heroText, margin, 308, heroSize, INK));
  }

  parts.push(
    label(
      `small seal script-inspired English typeface / uppercase ${padCount(groups.drawnUppercase.length)} of ${groups.uppercase.length} / lowercase ${padCount(groups.drawnLowercase.length)} of ${groups.lowercase.length}`,
      margin + 4,
      372,
      { size: 16, fill: INK_SOFT, weight: 400, spacing: 0.5 },
    ),
    `<line x1="${margin}" y1="404" x2="${W - margin}" y2="404" stroke="${LINE}" stroke-width="1"/>`,
  );

  function appendCase({ title, chars, drawn, labelY, rowBaselines, gridTop, gridBottom }) {
    parts.push(
      label(title, margin, labelY, { fill: ACCENT }),
      label(
        `DRAWN ${padCount(drawn.length)} / EMPTY ${padCount(chars.length - drawn.length)}`,
        W - margin,
        labelY,
        { anchor: "end" },
      ),
    );
    for (let column = 0; column <= GRID_COLUMNS; column += 1) {
      const x = gridX + column * cellWidth;
      parts.push(
        `<line x1="${x}" y1="${gridTop}" x2="${x}" y2="${gridBottom}" stroke="#2b2824" stroke-width="1"/>`,
      );
    }
    for (const baseline of rowBaselines) {
      parts.push(
        `<line x1="${gridX}" y1="${baseline}" x2="${gridX + GRID_COLUMNS * cellWidth}" y2="${baseline}" stroke="#4b463e" stroke-width="1"/>`,
        `<line x1="${gridX}" y1="${baseline - gridSize * 0.75}" x2="${gridX + GRID_COLUMNS * cellWidth}" y2="${baseline - gridSize * 0.75}" stroke="#39352f" stroke-width="1" stroke-dasharray="1 7" stroke-linecap="round"/>`,
      );
    }
    for (let index = 0; index < chars.length; index += 1) {
      const char = chars[index];
      const column = index % GRID_COLUMNS;
      const row = Math.floor(index / GRID_COLUMNS);
      const originX = gridX + column * cellWidth;
      const baseline = rowBaselines[row];
      const isDrawn = drawn.includes(char);
      if (isDrawn) {
        parts.push(displayPath(font, char, originX, baseline, gridSize, INK));
      }
      parts.push(
        label(padCount(index + 1), originX + cellWidth / 2, baseline + 26, {
          size: 10,
          fill: isDrawn ? INK_SOFT : MUTED,
          anchor: "middle",
          spacing: 0.8,
        }),
      );
    }
  }

  appendCase({
    title: "UPPERCASE / A–Z",
    chars: groups.uppercase,
    drawn: groups.drawnUppercase,
    labelY: 438,
    rowBaselines: [540, 654],
    gridTop: 456,
    gridBottom: 696,
  });
  appendCase({
    title: "LOWERCASE / a–z",
    chars: groups.lowercase,
    drawn: groups.drawnLowercase,
    labelY: 746,
    rowBaselines: [848, 962],
    gridTop: 764,
    gridBottom: 1004,
  });

  parts.push(
    `<line x1="${margin}" y1="1032" x2="${W - margin}" y2="1032" stroke="${LINE}" stroke-width="1"/>`,
    label("STATUS", margin, 1068, { fill: ACCENT }),
    `<line x1="548" y1="1086" x2="548" y2="1248" stroke="#34312c" stroke-width="1"/>`,
    `<line x1="1072" y1="1086" x2="1072" y2="1248" stroke="#34312c" stroke-width="1"/>`,
    label(padCount(groups.drawn.length), margin, 1178, {
      size: 92,
      fill: INK,
      weight: 400,
      spacing: -1,
    }),
    label("AUTHORED LETTERS", margin + 4, 1216, { size: 10.5, fill: MUTED }),
    label(padCount(groups.pending.length), 602, 1178, {
      size: 92,
      fill: INK,
      weight: 400,
      spacing: -1,
    }),
    label("SLOTS LEFT EMPTY", 606, 1216, { size: 10.5, fill: MUTED }),
    label("00", 1126, 1178, {
      size: 92,
      fill: ACCENT,
      weight: 400,
      spacing: -1,
    }),
    label("GENERATED SUBSTITUTES", 1130, 1216, { size: 10.5, fill: MUTED }),
    `<line x1="${margin}" y1="1312" x2="${W - margin}" y2="1312" stroke="${LINE}" stroke-width="1"/>`,
    label("UPPERCASE AND LOWERCASE ARE SEPARATE CHARACTERS", margin, 1346, { size: 10.5 }),
    label(`VERSION ${config.version} / ${groups.pending.length} OPEN ${plural(groups.pending.length, "SLOT")}`, W - margin, 1346, {
      size: 10.5,
      anchor: "end",
    }),
    "</svg>",
  );
  return parts.join("\n");
}

function createCaseSection(font, { name, range, chars, drawn }) {
  const cells = chars
    .map((char, index) => {
      const isDrawn = drawn.includes(char);
      return `<div class="glyph${isDrawn ? " is-authored" : " is-empty"}" aria-label="${char}: ${isDrawn ? "drawn" : "not drawn yet"}"><span class="glyph-index">${padCount(index + 1)}</span>${isDrawn ? `<span class="glyph-letter type">${char}</span>` : ""}</div>`;
    })
    .join("\n            ");
  return `<div class="case-block">
          <div class="case-meta">
            <h3>${name}</h3>
            <span>${range} / ${padCount(drawn.length)} DRAWN / ${padCount(chars.length - drawn.length)} EMPTY</span>
          </div>
          <div class="glyph-grid">
            ${cells}
          </div>
        </div>`;
}

function main() {
  if (!fs.existsSync(otfPath) || !fs.existsSync(woffPath)) {
    throw new Error("Missing built font. Run `pnpm build` before `pnpm preview`.");
  }
  const otf = fs.readFileSync(otfPath);
  const font = opentype.parse(toArrayBuffer(otf));
  const groups = glyphGroups(font);
  fs.mkdirSync(distDir, { recursive: true });

  const specimenSvg = createSpecimenSvg(font);
  fs.writeFileSync(path.join(distDir, "specimen.svg"), specimenSvg);

  const caseSections = [
    createCaseSection(font, {
      name: "uppercase",
      range: "A–Z",
      chars: groups.uppercase,
      drawn: groups.drawnUppercase,
    }),
    createCaseSection(font, {
      name: "lowercase",
      range: "a–z",
      chars: groups.lowercase,
      drawn: groups.drawnLowercase,
    }),
  ].join("\n        ");

  const template = fs.readFileSync(templatePath, "utf8");
  const html = template
    .replaceAll("{{CASE_SECTIONS}}", caseSections)
    .replaceAll("{{VERSION}}", config.version)
    .replaceAll("{{FAMILY_NAME}}", config.familyName)
    .replaceAll("{{TOTAL_COUNT}}", String(groups.charset.length))
    .replaceAll("{{AUTHORED_COUNT}}", padCount(groups.drawn.length))
    .replaceAll("{{PENDING_COUNT}}", padCount(groups.pending.length))
    .replaceAll("{{UPPERCASE_AUTHORED_COUNT}}", padCount(groups.drawnUppercase.length))
    .replaceAll("{{LOWERCASE_AUTHORED_COUNT}}", padCount(groups.drawnLowercase.length))
    .replaceAll("{{UPPERCASE_PENDING_COUNT}}", padCount(groups.pendingUppercase.length))
    .replaceAll("{{LOWERCASE_PENDING_COUNT}}", padCount(groups.pendingLowercase.length))
    .replaceAll("{{AUTHORED_LIST}}", groups.drawn.join(", "))
    .replaceAll("{{AUTHORED_HERO}}", groups.drawn.join(""));
  fs.writeFileSync(path.join(distDir, "index.html"), html);

  console.log(`Preview written: ${path.relative(root, path.join(distDir, "specimen.svg"))}, ${path.relative(root, path.join(distDir, "index.html"))}`);
  console.log(`  Uppercase drawn: ${groups.drawnUppercase.length}/${groups.uppercase.length}; lowercase drawn: ${groups.drawnLowercase.length}/${groups.lowercase.length}`);
}

main();
