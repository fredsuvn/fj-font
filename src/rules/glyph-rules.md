# Glyph Master Rules

## Files and naming

- Lowercase letters use `src/glyphs/lower-<letter>.svg`, for example `lower-d.svg`.
- Uppercase letters use `src/glyphs/upper-<letter>.svg`, for example `upper-A.svg`.
- SVG files whose names start with an underscore are reference files and do not enter the font: `_guides.svg` and `_reference-sheet.svg`.
- The file name, `<title>` text, and artwork group `id` must all be the same:

  ```text
  lower-d.svg  →  <title>lower-d</title>  →  <g id="lower-d">
  upper-A.svg  →  <title>upper-A</title>  →  <g id="upper-A">
  ```

- Do not create placeholder files or substitute glyphs for missing letters. The build reports them as empty.

## Canvas and guides

- Canvas: `width="64" height="64" viewBox="0 0 64 64"`.
- Background: `<rect width="64" height="64" fill="#3f3f3f"/>`.
- Four horizontal reference lines:

  | Position | Meaning |
  | ---: | --- |
  | `y = 8` | Ascender line / uppercase top reference |
  | `y = 32` | Lowercase x-height top |
  | `y = 56` | Baseline |
  | `y = 62` | Descender centerline (the stroke outer edge reaches about 63, leaving 1 unit of margin) |

- The bottom edge `y = 64` is not drawn.
- Reference line style: `stroke="#8a8a8a"`, `stroke-width="0.5"`, `stroke-dasharray="2 3"`, `fill="none"`. The baseline may use `stroke="#d5aa52"` and `stroke-width="0.65"` to stand out.
- Every glyph SVG contains a copy of the same reference guide group as `_guides.svg`:

  ```xml
  <g id="reference-guides"
     fill="none" stroke="#8a8a8a" stroke-width="0.5" stroke-linecap="butt" stroke-dasharray="2 3"
  >
    <line x1="0" y1="8" x2="64" y2="8"/>
    <line x1="0" y1="32" x2="64" y2="32"/>
    <line x1="0" y1="62" x2="64" y2="62" stroke-opacity="0.85"/>
    <line x1="0" y1="56" x2="64" y2="56" stroke="#d5aa52" stroke-width="0.65"/>
  </g>
  ```

- The drawing order must be: **background → reference guide group → artwork group**.
- The reference guide group must stay outside and before the artwork group. SVG elements drawn later cover elements drawn earlier, so this order lets the glyph strokes cover the guides.
- Do not put reference guides inside the artwork group. The builder reads only the artwork group; guides placed inside it would be treated as glyph strokes, and dashed strokes would cause a build error.

## Artwork group

- The artwork group contains only the glyph strokes themselves: `fill="none"`, a non-`none` `stroke`, a positive `stroke-width`, `stroke-linecap="round"`, and `stroke-linejoin="round"`.
- The current stroke width is 2 canvas units.
- Supported elements: `path`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, and `rect`. Nested `<g>` elements inherit stroke properties.
- Supported transforms: translation, rotation, and uniform scaling.
- The following cause build errors: filled shapes, dashed glyph strokes, `use`, text elements, `clipPath`, `mask`, filters, and external styles.
- Use only glyphs authored by the designer. The builder does not add missing glyphs or generate substitute outlines.

## Build and check

```bash
pnpm build
pnpm check
pnpm preview
```

- `pnpm build` compiles the available glyphs and lists missing uppercase and lowercase masters separately.
- `pnpm check` confirms that missing characters are not mapped in the font.
- `pnpm preview` generates `dist/specimen.svg` and `dist/index.html` from the compiled OTF.
