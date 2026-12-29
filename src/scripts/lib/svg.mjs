import { XMLParser } from "fast-xml-parser";
import svgpath from "svgpath";

const SHAPE_TAGS = new Set([
  "path",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "rect",
]);

const IGNORED_TAGS = new Set(["title", "desc", "metadata"]);

const PRESENTATION_ATTRIBUTES = {
  fill: "fill",
  stroke: "stroke",
  "stroke-width": "strokeWidth",
  "stroke-linecap": "linecap",
  "stroke-linejoin": "linejoin",
  "stroke-dasharray": "dashArray",
  "stroke-dashoffset": "dashOffset",
  "stroke-opacity": "strokeOpacity",
  "vector-effect": "vectorEffect",
};

const IDENTITY = [1, 0, 0, 1, 0, 0];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  parseAttributeValue: false,
  parseTagValue: false,
  trimValues: true,
  allowBooleanAttributes: true,
});

function fail(label, message) {
  throw new Error(`${label}: ${message}`);
}

function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function childEntries(node) {
  // Attributes and text nodes are parsed as strings; child elements are
  // objects or arrays of objects.
  return Object.entries(node).filter(
    ([key, value]) => key !== "#text" && value !== null && typeof value === "object",
  );
}

function parseNumber(value, what, label) {
  if (value === undefined || value === null || value === "") {
    fail(label, `missing numeric attribute "${what}"`);
  }
  const text = String(value).trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
    fail(label, `attribute "${what}" must be a plain number, got "${text}"`);
  }
  const number = Number(text);
  if (!Number.isFinite(number)) {
    fail(label, `attribute "${what}" is not a finite number: "${text}"`);
  }
  return number;
}

function optionalNumber(node, name, fallback, label) {
  return node[name] === undefined
    ? fallback
    : parseNumber(node[name], name, label);
}

function multiply(m1, m2) {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

function applyMatrix(matrix, point) {
  const [a, b, c, d, e, f] = matrix;
  const [x, y] = point;
  return [a * x + c * y + e, b * x + d * y + f];
}

function parseTransform(transform, label) {
  if (!transform) return IDENTITY;
  const text = String(transform).trim();
  const functionPattern = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let result = IDENTITY;
  let cursor = 0;
  let match;

  while ((match = functionPattern.exec(text)) !== null) {
    if (text.slice(cursor, match.index).trim() !== "") {
      fail(label, `invalid transform "${text}" near "${text.slice(cursor, match.index)}"`);
    }
    cursor = functionPattern.lastIndex;
    const name = match[1].toLowerCase();
    const argsText = match[2].trim();
    const args = argsText === "" ? [] : argsText.split(/[\s,]+/).map(Number);
    if (args.some((value) => !Number.isFinite(value))) {
      fail(label, `non-numeric argument in transform "${match[0]}"`);
    }
    const requireArgs = (count) => {
      if (args.length !== count) {
        fail(label, `transform "${name}" expects ${count} arguments, got ${args.length}`);
      }
    };
    let transformMatrix;

    switch (name) {
      case "matrix":
        requireArgs(6);
        transformMatrix = args;
        break;
      case "translate":
        if (args.length < 1 || args.length > 2) {
          fail(label, `transform "translate" expects 1 or 2 arguments, got ${args.length}`);
        }
        transformMatrix = [1, 0, 0, 1, args[0], args[1] ?? 0];
        break;
      case "scale":
        if (args.length < 1 || args.length > 2) {
          fail(label, `transform "scale" expects 1 or 2 arguments, got ${args.length}`);
        }
        transformMatrix = [args[0], 0, 0, args[1] ?? args[0], 0, 0];
        break;
      case "rotate": {
        if (args.length !== 1 && args.length !== 3) {
          fail(label, `transform "rotate" expects 1 or 3 arguments, got ${args.length}`);
        }
        const radians = (args[0] * Math.PI) / 180;
        const cos = Math.cos(radians);
        const sin = Math.sin(radians);
        const rotation = [cos, sin, -sin, cos, 0, 0];
        if (args.length === 3) {
          const [cx, cy] = [args[1], args[2]];
          transformMatrix = multiply(
            multiply([1, 0, 0, 1, cx, cy], rotation),
            [1, 0, 0, 1, -cx, -cy],
          );
        } else {
          transformMatrix = rotation;
        }
        break;
      }
      case "skewx":
        requireArgs(1);
        transformMatrix = [1, 0, Math.tan((args[0] * Math.PI) / 180), 1, 0, 0];
        break;
      case "skewy":
        requireArgs(1);
        transformMatrix = [1, Math.tan((args[0] * Math.PI) / 180), 0, 1, 0, 0];
        break;
      default:
        fail(label, `unsupported transform "${name}"`);
    }
    result = multiply(result, transformMatrix);
  }

  if (text.slice(cursor).trim() !== "") {
    fail(label, `invalid transform "${text}"`);
  }
  return result;
}

function conformalScale(matrix, label) {
  const [a, b, c, d] = matrix;
  const xScale = Math.hypot(a, b);
  const yScale = Math.hypot(c, d);
  const dot = a * c + b * d;
  const tolerance = 1e-6 * Math.max(1, xScale, yScale);
  if (
    xScale <= 0 ||
    Math.abs(xScale - yScale) > tolerance ||
    Math.abs(dot) > tolerance
  ) {
    fail(
      label,
      "stroke width cannot follow a non-uniform or skewed transform; use translation, rotation, or uniform scale",
    );
  }
  return xScale;
}

function parseStyleDeclarations(style, label) {
  const result = {};
  if (style === undefined || style === null || String(style).trim() === "") {
    return result;
  }
  for (const declaration of String(style).split(";")) {
    if (declaration.trim() === "") continue;
    const colon = declaration.indexOf(":");
    if (colon < 0) fail(label, `invalid style declaration "${declaration.trim()}"`);
    result[declaration.slice(0, colon).trim()] = declaration.slice(colon + 1).trim();
  }
  return result;
}

function resolveStyle(node, inherited, label) {
  const style = { ...inherited };
  for (const [attribute, property] of Object.entries(PRESENTATION_ATTRIBUTES)) {
    if (node[attribute] !== undefined && String(node[attribute]).trim() !== "") {
      style[property] = String(node[attribute]).trim();
    }
  }
  const inline = parseStyleDeclarations(node.style, label);
  for (const [property, value] of Object.entries(inline)) {
    if (property in PRESENTATION_ATTRIBUTES) {
      style[PRESENTATION_ATTRIBUTES[property]] = value;
    } else if (property !== "fill-opacity" && property !== "opacity") {
      fail(label, `unsupported style property "${property}"`);
    }
  }
  return style;
}

function ellipsePath(cx, cy, rx, ry) {
  if (rx <= 0 || ry <= 0) {
    return "";
  }
  return [
    `M ${cx + rx} ${cy}`,
    `A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy}`,
    `A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy}`,
    "Z",
  ].join(" ");
}

function primitiveToPath(tag, node, label) {
  switch (tag) {
    case "path": {
      const d = node.d === undefined ? "" : String(node.d);
      if (d.trim() === "") fail(label, "<path> is missing its d attribute");
      return { d, closedHint: null };
    }
    case "circle": {
      const cx = optionalNumber(node, "cx", 0, label);
      const cy = optionalNumber(node, "cy", 0, label);
      const r = parseNumber(node.r, "r", label);
      if (r <= 0) fail(label, "<circle> radius must be greater than zero");
      return { d: ellipsePath(cx, cy, r, r), closedHint: true };
    }
    case "ellipse": {
      const cx = optionalNumber(node, "cx", 0, label);
      const cy = optionalNumber(node, "cy", 0, label);
      const rx = parseNumber(node.rx, "rx", label);
      const ry = parseNumber(node.ry, "ry", label);
      if (rx <= 0 || ry <= 0) {
        fail(label, "<ellipse> radii must be greater than zero");
      }
      return { d: ellipsePath(cx, cy, rx, ry), closedHint: true };
    }
    case "line": {
      const x1 = optionalNumber(node, "x1", 0, label);
      const y1 = optionalNumber(node, "y1", 0, label);
      const x2 = optionalNumber(node, "x2", 0, label);
      const y2 = optionalNumber(node, "y2", 0, label);
      return { d: `M ${x1} ${y1} L ${x2} ${y2}`, closedHint: false };
    }
    case "polyline":
    case "polygon": {
      if (node.points === undefined) fail(label, `<${tag}> is missing its points attribute`);
      const values = (String(node.points).match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);
      if (values.length < 4 || values.length % 2 !== 0) {
        fail(label, `<${tag}> needs an even number of at least two coordinate pairs`);
      }
      const commands = [];
      for (let index = 0; index < values.length; index += 2) {
        commands.push(`${index === 0 ? "M" : "L"} ${values[index]} ${values[index + 1]}`);
      }
      const isPolygon = tag === "polygon";
      if (isPolygon) commands.push("Z");
      return { d: commands.join(" "), closedHint: isPolygon };
    }
    case "rect": {
      const x = optionalNumber(node, "x", 0, label);
      const y = optionalNumber(node, "y", 0, label);
      const width = parseNumber(node.width, "width", label);
      const height = parseNumber(node.height, "height", label);
      if (width <= 0 || height <= 0) {
        fail(label, "<rect> width and height must be greater than zero");
      }
      let rx = node.rx === undefined ? undefined : parseNumber(node.rx, "rx", label);
      let ry = node.ry === undefined ? undefined : parseNumber(node.ry, "ry", label);
      if (rx === undefined && ry !== undefined) rx = ry;
      if (ry === undefined && rx !== undefined) ry = rx;
      rx = Math.min(Math.max(rx ?? 0, 0), width / 2);
      ry = Math.min(Math.max(ry ?? 0, 0), height / 2);
      if (rx === 0 || ry === 0) {
        return {
          d: `M ${x} ${y} H ${x + width} V ${y + height} H ${x} Z`,
          closedHint: true,
        };
      }
      return {
        d: [
          `M ${x + rx} ${y}`,
          `H ${x + width - rx}`,
          `A ${rx} ${ry} 0 0 1 ${x + width} ${y + ry}`,
          `V ${y + height - ry}`,
          `A ${rx} ${ry} 0 0 1 ${x + width - rx} ${y + height}`,
          `H ${x + rx}`,
          `A ${rx} ${ry} 0 0 1 ${x} ${y + height - ry}`,
          `V ${y + ry}`,
          `A ${rx} ${ry} 0 0 1 ${x + rx} ${y}`,
          "Z",
        ].join(" "),
        closedHint: true,
      };
    }
    default:
      fail(label, `unsupported SVG element <${tag}>`);
  }
}

function samePoint(a, b) {
  return Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
}

function distanceSquaredToChord(point, start, end) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) {
    return (point[0] - start[0]) ** 2 + (point[1] - start[1]) ** 2;
  }
  const cross = (point[0] - start[0]) * dy - (point[1] - start[1]) * dx;
  return (cross * cross) / lengthSquared;
}

function flattenCubic(p0, p1, p2, p3, tolerance, output, depth = 0) {
  const toleranceSquared = tolerance * tolerance;
  const flat =
    depth >= 16 ||
    Math.max(
      distanceSquaredToChord(p1, p0, p3),
      distanceSquaredToChord(p2, p0, p3),
    ) <= toleranceSquared;

  if (flat) {
    if (!samePoint(output[output.length - 1], p3)) output.push(p3);
    return;
  }

  const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const p01 = midpoint(p0, p1);
  const p12 = midpoint(p1, p2);
  const p23 = midpoint(p2, p3);
  const p012 = midpoint(p01, p12);
  const p123 = midpoint(p12, p23);
  const p0123 = midpoint(p012, p123);
  flattenCubic(p0, p01, p012, p0123, tolerance, output, depth + 1);
  flattenCubic(p0123, p123, p23, p3, tolerance, output, depth + 1);
}

function flattenQuadratic(p0, p1, p2, tolerance, output, depth) {
  const c1 = [
    p0[0] + (2 / 3) * (p1[0] - p0[0]),
    p0[1] + (2 / 3) * (p1[1] - p0[1]),
  ];
  const c2 = [
    p2[0] + (2 / 3) * (p1[0] - p2[0]),
    p2[1] + (2 / 3) * (p1[1] - p2[1]),
  ];
  flattenCubic(p0, c1, c2, p2, tolerance, output, depth);
}

function pathToSubpaths(d, tolerance, label) {
  let normalized;
  try {
    normalized = svgpath(d).abs().unshort().unarc();
  } catch (error) {
    fail(label, `could not parse path data: ${error.message}`);
  }
  if (normalized.err) {
    fail(label, `could not parse path data: ${normalized.err}`);
  }

  const subpaths = [];
  let current = [0, 0];
  let start = [0, 0];
  let active = null;

  const ensureActive = () => {
    if (!active) {
      active = { points: [current], closed: false, painted: false };
      start = current;
    }
    return active;
  };
  const finishActive = (closed) => {
    if (!active) return;
    active.closed = closed;
    // A bare moveto (including the "M32,32 m..." repositioning idiom in the
    // original artworks) does not paint anything by itself.
    if (active.painted) subpaths.push(active);
    active = null;
  };

  for (const segment of normalized.segments) {
    const [command, ...args] = segment;
    switch (command) {
      case "M":
        finishActive(false);
        current = [args[0], args[1]];
        start = current;
        active = { points: [current], closed: false, painted: false };
        break;
      case "L":
        ensureActive().painted = true;
        current = [args[0], args[1]];
        if (!samePoint(active.points[active.points.length - 1], current)) {
          active.points.push(current);
        }
        break;
      case "H":
        ensureActive().painted = true;
        current = [args[0], current[1]];
        if (!samePoint(active.points[active.points.length - 1], current)) {
          active.points.push(current);
        }
        break;
      case "V":
        ensureActive().painted = true;
        current = [current[0], args[0]];
        if (!samePoint(active.points[active.points.length - 1], current)) {
          active.points.push(current);
        }
        break;
      case "C": {
        ensureActive().painted = true;
        const p0 = current;
        const p1 = [args[0], args[1]];
        const p2 = [args[2], args[3]];
        const p3 = [args[4], args[5]];
        flattenCubic(p0, p1, p2, p3, tolerance, active.points);
        current = p3;
        break;
      }
      case "Q": {
        ensureActive().painted = true;
        const p0 = current;
        const p1 = [args[0], args[1]];
        const p2 = [args[2], args[3]];
        flattenQuadratic(p0, p1, p2, tolerance, active.points);
        current = p2;
        break;
      }
      case "Z":
        finishActive(true);
        current = start;
        break;
      default:
        fail(label, `unsupported path command "${command}" after normalization`);
    }
  }
  finishActive(false);
  return subpaths;
}

function parseStrokeWidth(style, label) {
  const text = String(style.strokeWidth ?? "1").trim();
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?:px)?$/.exec(text);
  if (!match) {
    fail(label, `stroke-width must be a plain number or px value, got "${text}"`);
  }
  const value = Number(match[1]);
  if (!(value > 0)) fail(label, "stroke-width must be greater than zero");
  return value;
}

function validateRoundStroke(style, label) {
  const linecap = String(style.linecap ?? "butt").toLowerCase();
  const linejoin = String(style.linejoin ?? "miter").toLowerCase();
  if (linecap !== "round" || linejoin !== "round") {
    fail(
      label,
      `only round caps and round joins are supported (got stroke-linecap="${linecap}", stroke-linejoin="${linejoin}")`,
    );
  }
  if (style.dashArray && style.dashArray.toLowerCase() !== "none") {
    fail(label, "dashed strokes are not supported");
  }
  if (style.vectorEffect && style.vectorEffect.toLowerCase() !== "none") {
    fail(label, "vector-effect is not supported; stroke widths follow group scaling");
  }
  if (style.strokeOpacity !== undefined && Number(style.strokeOpacity) === 0) {
    return false;
  }
  return true;
}

function collectGroupsWithId(node, targetId, results, tag = null) {
  if (!node || typeof node !== "object") return;
  if (tag === "g" && node.id === targetId) {
    results.push(node);
  }
  for (const [childTag, value] of childEntries(node)) {
    for (const child of asArray(value)) {
      collectGroupsWithId(child, targetId, results, childTag);
    }
  }
}

/**
 * Parse one glyph SVG and flatten all stroked artwork to polylines.
 * Artwork outside the single group whose id equals the filename stem is
 * intentionally ignored, which is why the background and reference guides
 * never enter the font.
 */
export function readSvgStrokes(svgText, config, { label = "SVG", expectedId } = {}) {
  let document;
  try {
    document = xmlParser.parse(svgText);
  } catch (error) {
    fail(label, `invalid XML: ${error.message}`);
  }
  const svg = document.svg;
  if (!svg) fail(label, "root element must be <svg>");
  if (!expectedId) fail(label, "missing expected artwork group id");

  const title = typeof svg.title === "string" ? svg.title.trim() : "";
  if (title !== expectedId) {
    fail(
      label,
      `<title> must match the filename stem "${expectedId}", got "${title || "(missing)"}"`,
    );
  }

  const grid = config.grid;
  const viewBox = String(svg.viewBox ?? "").trim().split(/[\s,]+/).map(Number);
  if (
    viewBox.length !== 4 ||
    viewBox.some((value) => !Number.isFinite(value)) ||
    viewBox[0] !== 0 ||
    viewBox[1] !== 0 ||
    viewBox[2] !== grid.width ||
    viewBox[3] !== grid.height
  ) {
    fail(
      label,
      `viewBox must be "0 0 ${grid.width} ${grid.height}" so the source matches the font grid`,
    );
  }

  const artworkGroups = [];
  collectGroupsWithId(svg, expectedId, artworkGroups);
  if (artworkGroups.length === 0) {
    fail(label, `no artwork group found; expected <g id="${expectedId}">`);
  }
  if (artworkGroups.length > 1) {
    fail(label, `multiple <g id="${expectedId}"> groups found; keep one glyph per SVG`);
  }
  const artwork = artworkGroups[0];

  const tolerance = config.renderer.curveTolerance;
  const output = [];
  const baseStyle = {
    fill: "black",
    stroke: "none",
    strokeWidth: "1",
    linecap: "butt",
    linejoin: "miter",
    vectorEffect: "none",
  };

  function visitGroup(node, parentMatrix, inheritedStyle, groupLabel) {
    const style = resolveStyle(node, inheritedStyle, groupLabel);
    const matrix = multiply(parentMatrix, parseTransform(node.transform, groupLabel));

    for (const [tag, value] of childEntries(node)) {
      for (const child of asArray(value)) {
        const childLabel = `${groupLabel} <${tag}>`;
        if (IGNORED_TAGS.has(tag)) continue;
        if (tag === "g") {
          visitGroup(child, matrix, style, childLabel);
          continue;
        }
        if (!SHAPE_TAGS.has(tag)) {
          fail(childLabel, `unsupported element inside the artwork group`);
        }

        const shapeLabel = `${groupLabel} <${tag}>`;
        const shapeStyle = resolveStyle(child, style, shapeLabel);
        const fill = String(shapeStyle.fill ?? "black").trim().toLowerCase();
        if (fill !== "none") {
          fail(
            shapeLabel,
            `filled shapes are not supported; use a stroke-only centerline (set fill="none", got fill="${shapeStyle.fill}")`,
          );
        }
        if (String(shapeStyle.stroke ?? "none").trim().toLowerCase() === "none") {
          continue;
        }
        if (!validateRoundStroke(shapeStyle, shapeLabel)) continue;

        const strokeWidth = parseStrokeWidth(shapeStyle, shapeLabel);
        const scale = conformalScale(matrix, shapeLabel);
        const { d } = primitiveToPath(tag, child, shapeLabel);
        const subpaths = pathToSubpaths(d, tolerance, shapeLabel);
        for (const subpath of subpaths) {
          const points = subpath.points.map((point) => applyMatrix(matrix, point));
          output.push({
            points,
            closed: subpath.closed,
            strokeWidth: strokeWidth * scale,
            label: shapeLabel,
          });
        }
      }
    }
  }

  visitGroup(artwork, IDENTITY, baseStyle, label);
  if (output.length === 0) {
    fail(
      label,
      'no visible strokes found; set stroke="..." and stroke-linecap="round" on the artwork',
    );
  }
  return output;
}
