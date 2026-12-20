"""Pre-cuts the 3D letters: outlines plus a Voronoi fracture of every glyph the stage uses.

Anybody (OFL), weight 900, width 60. Writes lib/glyphs.json; coordinates are in em / 1000.
Needs fonttools, shapely and numpy:
  python build-glyphs.py Anybody[wdth,wght].ttf
"""
import json, sys
from pathlib import Path
import numpy as np
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from shapely import voronoi_polygons
from shapely.geometry import MultiPoint, Point, Polygon, box
from shapely.ops import unary_union

TEXT = "YOUR CODE IS ABOUT TO BREAK. FIX IT FIRST."
font = instantiateVariableFont(TTFont(sys.argv[1]), {"wdth": 60, "wght": 900})
upm = font["head"].unitsPerEm
glyphs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]


def contours(name):
    pen = DecomposingRecordingPen(glyphs)
    glyphs[name].draw(pen)
    out, cur = [], []
    for op, args in pen.value:
        if op == "moveTo":
            cur = [args[0]]
        elif op == "lineTo":
            cur.append(args[0])
        elif op == "qCurveTo":
            # TrueType implied on-curve points
            pts = list(args)
            p0 = cur[-1]
            for i in range(len(pts) - 1):
                c = pts[i]
                e = pts[i + 1] if i == len(pts) - 2 else ((c[0] + pts[i + 1][0]) / 2, (c[1] + pts[i + 1][1]) / 2)
                for t in np.linspace(0, 1, 7)[1:]:
                    cur.append(tuple((1 - t) ** 2 * p0[k] + 2 * t * (1 - t) * c[k] + t * t * e[k] for k in (0, 1)))
                p0 = e
        elif op == "closePath":
            out.append(cur)
    return out


def glyph_shape(name):
    shape = Polygon()
    for c in contours(name):  # even-odd, which also handles overlaps of counters
        shape = shape.symmetric_difference(Polygon(c).buffer(0))
    return shape.simplify(upm * 0.0012)


def parts(g):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > (upm * 0.012) ** 2]


def ring(r):
    return [round(v / upm * 1000) for xy in list(r.coords)[:-1] for v in xy]


def poly(p):
    return [ring(p.exterior), *[ring(h) for h in p.interiors]]


rng = np.random.default_rng(252)
out = {"cap": round(font["OS/2"].sCapHeight / upm * 1000), "glyphs": {}}
for ch in sorted(set(TEXT.replace(" ", ""))):
    name = cmap[ord(ch)]
    shape = glyph_shape(name)
    x0, y0, x1, y1 = shape.bounds
    n = 4 if ch == "." else max(9, int(shape.area / (upm * 0.15) ** 2))
    seeds = []
    while len(seeds) < n:
        p = Point(rng.uniform(x0, x1), rng.uniform(y0, y1))
        if shape.contains(p):
            seeds.append(p)
    cells = voronoi_polygons(MultiPoint(seeds), extend_to=box(x0 - 99, y0 - 99, x1 + 99, y1 + 99))
    shards = [q for c in cells.geoms for q in parts(c.intersection(shape))]
    out["glyphs"][ch] = {"w": round(hmtx[name][0] / upm * 1000), "outline": [poly(p) for p in parts(shape)], "shards": [poly(p) for p in shards]}
    assert abs(unary_union(shards).area / shape.area - 1) < 0.01, ch
out["space"] = round(hmtx[cmap[32]][0] / upm * 1000)
path = Path(__file__).parent.parent / "lib" / "glyphs.json"
path.write_text(json.dumps(out, separators=(",", ":")))
print(len(out["glyphs"]), "glyphs,", sum(len(g["shards"]) for g in out["glyphs"].values()), "shards,", path.stat().st_size, "bytes")
