<p>
  <a href="README.md"><kbd>English</kbd></a>
  &nbsp;·&nbsp;
  <a href="README.zh-CN.md"><kbd><strong>中文</strong></kbd></a>
</p>

# FJ Font

FJ Font 是一套仍在制作中的小篆风格英文字体。字形以 SVG 描边母版绘制，再由 Node.js 编译为 OpenType 与 WOFF 字体。

![FJ Font 校样](dist/specimen.svg)

## 当前状态

- **大小写：**大写和小写是两组独立字符。`lower-a.svg`–`lower-z.svg` 映射到小写字母；大写母版使用 `upper-A.svg`–`upper-Z.svg`。大小写前缀让两组母版在大小写不敏感的文件系统上也能同时存在。
- **已实现字形：**小写 `d f h s t`，共 5 个，占 26 个小写字母中的 5 个；大写字母尚未实现。
- **尚未实现：**全部 26 个大写字母，以及 21 个小写字母（`a b c e g i j k l m n o p q r u v w x y z`）。这些字符不存在于字体中，也没有占位字形。
- **字体包含的字形：**`.notdef`、空格，以及上述 5 个手绘小写字母。
- **版本：**0.1.0 · Regular 400 · Apache-2.0。

## 快速开始

需要 Node.js 20 或更高版本，并确保 `node` 和 `pnpm` 已加入 `PATH`。

```bash
pnpm install
pnpm build    # 编译当前已有的 A-Z / a-z SVG 母版
pnpm check    # 校验字体文件
pnpm preview  # 重新生成 dist/specimen.svg 和 dist/index.html
```

也可以使用 npm 命令。`pnpm build` 会分别列出缺失的大写和小写字母，并把它们排除在字体之外；`pnpm check` 会确认这些字符没有被写入 `cmap`。

输出文件：[fj-font.otf](dist/fj-font.otf) 和 [fj-font.woff](dist/fj-font.woff)。浏览器样张是 [dist/index.html](dist/index.html)，从同一目录加载 `fj-font.woff`；如果浏览器禁止在 `file://` 下加载本地字体，请用本地静态服务器打开项目。

## 项目结构

```text
src/glyphs/               SVG 母版：lower-d/f/h/s/t.svg、_guides.svg、_reference-sheet.svg
src/scripts/              构建、校验、校样入口，以及 lib/ 与 templates/
src/rules/glyph-rules.md  字形母版规则
dist/                     fj-font.otf、fj-font.woff、index.html、specimen.svg
font.config.mjs           大小写字符集、字体名、度量、网格和输出设置
README.md                 英文说明
README.zh-CN.md           中文说明
```

## 构建流程

```text
src/glyphs/*.svg → src/scripts/lib/svg.mjs → src/scripts/lib/strokes.mjs → src/scripts/lib/font.mjs
                                                                        → dist/fj-font.otf + dist/fj-font.woff
```

SVG 描边先折线化为中心线，再展开为填充轮廓，通过布尔并集合并重叠区域，最后写成 CFF 轮廓。构建只读取 id 与文件名主干相同的画稿组内部的内容（例如 `<g id="lower-d">`），背景和参考线都会被忽略。

## 参考项目

- [Inter](https://github.com/rsms/inter) — SIL OFL 1.1
- [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) — SIL OFL 1.1
- [Recursive](https://github.com/arrowtype/recursive) — SIL OFL 1.1

## 许可

Apache-2.0，详见 [LICENSE](LICENSE)。
