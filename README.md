<p>
  <a href="README.md"><kbd><strong>English (default)</strong></kbd></a>
  &nbsp;·&nbsp;
  <a href="README.zh-CN.md"><kbd>中文</kbd></a>
</p>

# FJ Font

FJ Font is a work-in-progress English typeface in the style of Chinese small seal script (小篆, xiǎozhuàn). Its glyphs are drawn as SVG stroke masters and compiled to OpenType and WOFF with Node.js.

![FJ Font specimen](dist/specimen.svg)

## Status

- **Case:** Uppercase and lowercase are separate character sets. Files `lower-a.svg`–`lower-z.svg` map to lowercase letters; uppercase masters use `upper-A.svg`–`upper-Z.svg`. The case prefix keeps both forms distinct on case-insensitive file systems.
- **Implemented forms:** lowercase `d f h s t` — 5 of 26 lowercase forms. No uppercase forms are implemented yet.
- **Not implemented:** all 26 uppercase forms and 21 lowercase forms (`a b c e g i j k l m n o p q r u v w x y z`). These are absent from the font and have no placeholder glyphs.
- **Glyphs in the font:** `.notdef`, space, and the five authored lowercase letters.
- **Version:** 0.1.0 · Regular 400 · Apache-2.0.

## Quick start

Requires Node.js 20 or newer, with `node` and `pnpm` on `PATH`.

```bash
pnpm install
pnpm build    # compile the existing A-Z / a-z SVG masters
pnpm check    # validate the font files
pnpm preview  # rebuild dist/specimen.svg and dist/index.html
```

`npm` equivalents also work. `pnpm build` reports missing uppercase and lowercase forms separately and leaves them out of the font. `pnpm check` confirms that those characters have no `cmap` mapping.

Output files: [fj-font.otf](dist/fj-font.otf) and [fj-font.woff](dist/fj-font.woff). The browser specimen is [dist/index.html](dist/index.html); it loads `fj-font.woff` from the same directory. If a browser blocks local font files under `file://`, serve the repository with a local static server.

## Project layout

```text
src/glyphs/               SVG masters: lower-d/f/h/s/t.svg, _guides.svg, _reference-sheet.svg
src/scripts/              build, check and preview entry points, plus lib/ and templates/
src/rules/glyph-rules.md  glyph authoring rules
dist/                     fj-font.otf, fj-font.woff, index.html, specimen.svg
font.config.mjs           case sets, family names, metrics, grid and output settings
README.md                 English
README.zh-CN.md           Chinese
```

## Build pipeline

```text
src/glyphs/*.svg → src/scripts/lib/svg.mjs → src/scripts/lib/strokes.mjs → src/scripts/lib/font.mjs
                                                                        → dist/fj-font.otf + dist/fj-font.woff
```

SVG strokes are flattened to centrelines, expanded to filled outlines, merged with a boolean union, and written as CFF outlines. Only the artwork inside the group whose id equals the filename stem (for example `<g id="lower-d">`) is used; the background and reference guides are ignored.

## References

- [Inter](https://github.com/rsms/inter) — SIL OFL 1.1
- [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) — SIL OFL 1.1
- [Recursive](https://github.com/arrowtype/recursive) — SIL OFL 1.1

## License

Apache-2.0. See [LICENSE](LICENSE).
