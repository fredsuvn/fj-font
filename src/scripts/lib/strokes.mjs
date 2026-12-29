import ClipperLib from "clipper-lib";

const C = ClipperLib;

function area(points) {
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const x1 = current.x ?? current.X;
    const y1 = current.y ?? current.Y;
    const x2 = next.x ?? next.X;
    const y2 = next.y ?? next.Y;
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

function sameIntPoint(a, b) {
  return (a.x ?? a.X) === (b.x ?? b.X) && (a.y ?? a.Y) === (b.y ?? b.Y);
}

function cleanFontContour(points) {
  let result = [];
  for (const point of points) {
    if (result.length === 0 || !sameIntPoint(result[result.length - 1], point)) {
      result.push(point);
    }
  }
  if (result.length > 1 && sameIntPoint(result[0], result[result.length - 1])) {
    result.pop();
  }

  let changed = true;
  while (changed && result.length >= 3) {
    changed = false;
    const next = [];
    for (let index = 0; index < result.length; index += 1) {
      const previous = result[(index - 1 + result.length) % result.length];
      const current = result[index];
      const following = result[(index + 1) % result.length];
      const cross =
        (current.x - previous.x) * (following.y - current.y) -
        (current.y - previous.y) * (following.x - current.x);
      const between =
        (current.x - previous.x) * (following.x - current.x) +
          (current.y - previous.y) * (following.y - current.y) >
        0;
      if (cross === 0 && between) {
        changed = true;
        continue;
      }
      next.push(current);
    }
    result = next;
  }
  return result;
}

/**
 * Convert round-capped, round-joined SVG strokes into filled font contours.
 * ClipperOffset grows each centerline by half the stroke width, then a union
 * removes every self-overlap and produces clean outer contours and counters.
 */
export function strokesToFontContours(strokes, config) {
  const { unitsPerEm, advanceWidth, grid, renderer } = config;
  if (grid.width !== grid.height) {
    throw new Error("font.config.mjs: glyph grid must be square");
  }
  const fontScale = unitsPerEm / grid.width;
  const workScale = renderer.coordScale;
  // The artwork is drawn around the centre of the square source grid. Centre
  // that grid inside the (possibly narrower) font advance width.
  const xOffset = (grid.width / 2) * fontScale - advanceWidth / 2;
  const toWork = ([x, y]) => ({
    X: Math.round((x * fontScale - xOffset) * workScale),
    Y: Math.round((grid.baselineY - y) * fontScale * workScale),
  });

  const groups = new Map();
  const groupKey = (width, closed) => `${closed ? "closed" : "open"}:${width.toFixed(5)}`;
  const getGroup = (width, closed) => {
    const key = groupKey(width, closed);
    if (!groups.has(key)) {
      groups.set(key, { width, closed, paths: [] });
    }
    return groups.get(key);
  };

  const dots = [];

  for (const stroke of strokes) {
    const points = [];
    for (const point of stroke.points) {
      const work = toWork(point);
      if (points.length === 0 || !sameIntPoint(points[points.length - 1], work)) {
        points.push(work);
      }
    }
    let closed = stroke.closed;
    if (closed && points.length > 1 && sameIntPoint(points[0], points[points.length - 1])) {
      points.pop();
    }
    const delta = (stroke.strokeWidth * fontScale * workScale) / 2;
    if (points.length === 0) continue;
    if (points.length === 1 || (closed && points.length < 3)) {
      // A zero-length subpath with a round cap paints a filled disc (also used
      // by isolated dots such as the original t.svg).
      const path = new C.Path();
      const segments = 48;
      for (let index = 0; index < segments; index += 1) {
        const angle = (index / segments) * Math.PI * 2;
        path.push(
          new C.IntPoint(
            Math.round(points[0].X + delta * Math.cos(angle)),
            Math.round(points[0].Y + delta * Math.sin(angle)),
          ),
        );
      }
      dots.push(path);
      continue;
    }
    getGroup(stroke.strokeWidth, closed).paths.push(points);
  }

  const filledInputs = [...dots];
  for (const group of groups.values()) {
    const offset = new C.ClipperOffset();
    offset.ArcTolerance = renderer.arcTolerance;
    const joinType = C.JoinType.jtRound;
    const endType = group.closed ? C.EndType.etClosedLine : C.EndType.etOpenRound;
    for (const points of group.paths) {
      offset.AddPath(points, joinType, endType);
    }
    const solution = new C.Paths();
    offset.Execute(solution, (group.width * fontScale * workScale) / 2);
    filledInputs.push(...solution);
  }

  if (filledInputs.length === 0) {
    throw new Error("stroke expansion produced no geometry");
  }

  const clipper = new C.Clipper();
  clipper.AddPaths(filledInputs, C.PolyType.ptSubject, true);
  const tree = new C.PolyTree();
  const succeeded = clipper.Execute(
    C.ClipType.ctUnion,
    tree,
    C.PolyFillType.pftNonZero,
    C.PolyFillType.pftNonZero,
  );
  if (!succeeded) throw new Error("Clipper union failed while expanding strokes");

  const contours = [];
  for (const outerNode of tree.Childs()) {
    const outerWork = outerNode.Contour();
    if (outerWork.length < 3) continue;
    if (area(outerWork) < 0) outerWork.reverse();
    const outer = cleanFontContour(
      outerWork.map((point) => ({
        x: Math.round(point.X / workScale),
        y: Math.round(point.Y / workScale),
      })),
    );
    if (outer.length >= 3 && Math.abs(area(outer)) >= 0.5) {
      contours.push({ hole: false, points: outer });
    }

    for (const holeNode of outerNode.Childs()) {
      const holeWork = holeNode.Contour();
      if (holeWork.length < 3) continue;
      if (area(holeWork) > 0) holeWork.reverse();
      const hole = cleanFontContour(
        holeWork.map((point) => ({
          x: Math.round(point.X / workScale),
          y: Math.round(point.Y / workScale),
        })),
      );
      if (hole.length >= 3 && Math.abs(area(hole)) >= 0.5) {
        contours.push({ hole: true, points: hole });
      }
      if (holeNode.Childs().length > 0) {
        throw new Error("unexpected nested contour after stroke union");
      }
    }
  }

  if (contours.length === 0) {
    throw new Error("stroke expansion produced only degenerate contours");
  }

  const points = contours.flatMap((contour) => contour.points);
  const bounds = {
    xMin: Math.min(...points.map((point) => point.x)),
    xMax: Math.max(...points.map((point) => point.x)),
    yMin: Math.min(...points.map((point) => point.y)),
    yMax: Math.max(...points.map((point) => point.y)),
  };
  return {
    contours,
    bounds,
    pointCount: points.length,
    contourCount: contours.length,
    holeCount: contours.filter((contour) => contour.hole).length,
  };
}
