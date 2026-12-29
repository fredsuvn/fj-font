/**
 * Font-wide settings. Edit this file to rename the family or change metrics.
 * All source SVG geometry is measured against the grid below.
 */
export default {
  familyName: "FJ Font",
  styleName: "Regular",
  fullName: "FJ Font Regular",
  postScriptName: "FJFont-Regular",
  version: "0.1.0",
  designer: "FJ Font contributors",
  description: "A small seal script-inspired English typeface built from SVG strokes.",
  copyright: "Copyright 2026 FJ Font contributors",
  license: "Apache-2.0",
  licenseURL: "https://www.apache.org/licenses/LICENSE-2.0",

  unitsPerEm: 1000,
  advanceWidth: 1000,
  ascender: 800,
  descender: -200,
  lineGap: 0,

  grid: {
    width: 64,
    height: 64,
    // The source SVG uses y-down coordinates. These guides keep their meaning
    // in the font's y-up coordinate system.
    baselineY: 56,
    ascenderY: 8,
    descenderY: 62,
  },

  // Uppercase and lowercase are separate character sets. Lowercase masters
  // use lower-a.svg; uppercase masters use upper-A.svg. The case prefix keeps
  // both forms distinct on case-insensitive file systems.
  charset: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",

  directories: {
    glyphs: "src/glyphs",
    dist: "dist",
  },

  outputs: {
    baseName: "fj-font",
  },

  renderer: {
    // Geometry is calculated at 1/100 of a font unit, then rounded to integers
    // for the final OpenType outlines.
    coordScale: 100,
    curveTolerance: 0.003,
    arcTolerance: 1,
  },
};
