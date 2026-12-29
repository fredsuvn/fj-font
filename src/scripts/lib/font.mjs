import opentype from "opentype.js";
import ttf2woff from "ttf2woff";

export const NOTDEF_NAME = ".notdef";

export function makePath(contours) {
  const path = new opentype.Path();
  for (const contour of contours) {
    const [first, ...rest] = contour.points;
    path.moveTo(first.x, first.y);
    for (const point of rest) path.lineTo(point.x, point.y);
    path.close();
  }
  return path;
}

export function buildOpenTypeFont(config, glyphRecords) {
  const glyphs = [
    new opentype.Glyph({
      name: NOTDEF_NAME,
      advanceWidth: config.advanceWidth,
      path: new opentype.Path(),
    }),
    new opentype.Glyph({
      name: "space",
      unicode: 0x20,
      advanceWidth: config.advanceWidth,
      path: new opentype.Path(),
    }),
  ];

  for (const record of glyphRecords) {
    const { bounds } = record;
    glyphs.push(
      new opentype.Glyph({
        name: record.char,
        unicode: record.char.codePointAt(0),
        advanceWidth: record.advanceWidth,
        path: makePath(record.contours),
        xMin: bounds.xMin,
        xMax: bounds.xMax,
        yMin: bounds.yMin,
        yMax: bounds.yMax,
        leftSideBearing: bounds.xMin,
      }),
    );
  }

  const font = new opentype.Font({
    familyName: config.familyName,
    styleName: config.styleName,
    fullName: config.fullName,
    postScriptName: config.postScriptName,
    version: `Version ${config.version}`,
    designer: config.designer,
    description: config.description,
    copyright: config.copyright,
    license: config.license,
    licenseURL: config.licenseURL,
    unitsPerEm: config.unitsPerEm,
    ascender: config.ascender,
    descender: config.descender,
    weightClass: 400,
    widthClass: 5,
    panose: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    glyphs,
  });

  font.tables.os2 = {
    ...font.tables.os2,
    fsType: 0,
    sTypoAscender: config.ascender,
    sTypoDescender: config.descender,
    sTypoLineGap: config.lineGap,
    sxHeight: Math.round(
      ((config.grid.baselineY - config.grid.height / 2) / config.grid.height) *
        config.unitsPerEm,
    ),
    sCapHeight: Math.round(
      ((config.grid.baselineY - config.grid.ascenderY) / config.grid.height) *
        config.unitsPerEm,
    ),
  };

  const openType = Buffer.from(font.toArrayBuffer());
  const woff = Buffer.from(ttf2woff(new Uint8Array(openType)));
  // ttf2woff assumes a TrueType flavor. Our table is CFF ("OTTO"), so carry
  // the original sfnt flavor into the WOFF header before publishing it.
  if (openType.subarray(0, 4).toString("latin1") === "OTTO") {
    woff.write("OTTO", 4, 4, "latin1");
  } else {
    throw new Error("unexpected sfnt flavor while packing WOFF");
  }

  return { font, openType, woff };
}
