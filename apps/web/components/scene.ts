import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import glyphs from "@/lib/glyphs.json";
import run from "@/lib/run.json";

/** What the scroll position asks the stage to show. */
export interface StageState {
  scene: "open" | "end";
  /** 0..1 through the scene. */
  p: number;
  /** Pointer, -1..1 on each axis. */
  x: number;
  y: number;
}

export interface Stage {
  resize(): void;
  render(state: StageState): void;
  dispose(): void;
}

type Ring = number[];
interface Glyph {
  w: number;
  outline: Ring[][];
  shards: Ring[][];
}
interface Letter {
  glyph: Glyph;
  x: number;
  y: number;
  /** World units per 1/1000 em. */
  s: number;
}

const GLYPHS = glyphs.glyphs as Record<string, Glyph>;
const TOMATO = "#ff3d22";
const MAROON = "#4a0614";
const PINK = "#ffd3d6";
const ENAMEL = "#c4001f";

const FOV = 42;
const HOME = 10;
const DEPTH = 0.7;
const HITS_Z = -84;
/** How far from the two hits the camera comes to rest, past every other change. */
const STOP = 8;
const SLAB_H = 0.62;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const span = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Seeded, so the break looks the same on every visit and in both scroll directions. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Sets each line to the full width, like a poster, then shrinks the block if it is too tall. */
function setType(lines: string[], width: number, height: number): Letter[] {
  const gap = 0.2;
  const rows = lines.map((line) => {
    const w = [...line].reduce((n, c) => n + (c === " " ? glyphs.space * 0.8 : GLYPHS[c]!.w), 0);
    return { line, w, s: width / w };
  });
  const natural = rows.reduce((n, r) => n + r.s * glyphs.cap, 0);
  const k = Math.min(1, (height - gap * (rows.length - 1)) / natural);
  const letters: Letter[] = [];
  let y = (natural * k + gap * (rows.length - 1)) / 2;
  for (const r of rows) {
    const s = r.s * k;
    y -= s * glyphs.cap;
    let x = (-r.w * s) / 2;
    for (const c of r.line) {
      if (c === " ") {
        x += glyphs.space * 0.8 * s;
        continue;
      }
      const glyph = GLYPHS[c]!;
      letters.push({ glyph, x, y, s });
      x += glyph.w * s;
    }
    y -= gap;
  }
  return letters;
}

function toShape(rings: Ring[], l: Letter): THREE.Shape {
  const pts = (r: Ring) => {
    const out: THREE.Vector2[] = [];
    for (let i = 0; i < r.length; i += 2) out.push(new THREE.Vector2(l.x + r[i]! * l.s, l.y + r[i + 1]! * l.s));
    return out;
  };
  const shape = new THREE.Shape(pts(rings[0]!));
  shape.holes = rings.slice(1).map((r) => new THREE.Path(pts(r)));
  return shape;
}

function solidGeometry(letters: Letter[]) {
  const bevel = 0.045;
  const parts = letters.flatMap((l) =>
    l.glyph.outline.map((rings) => {
      const g = new THREE.ExtrudeGeometry(toShape(rings, l), {
        depth: DEPTH - bevel * 2,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelOffset: -bevel,
        bevelSegments: 4,
      });
      g.translate(0, 0, bevel - DEPTH / 2);
      return g;
    }),
  );
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  const creased = toCreasedNormals(merged, 0.7);
  if (creased !== merged) merged.dispose();
  // Keep the front and back truly flat, so reflections sweep across whole words instead of
  // breaking up over the triangles of each letter.
  const at = creased.attributes.position!;
  const normal = creased.attributes.normal!;
  const flat = DEPTH / 2 - 1e-4;
  for (let i = 0; i < at.count; i += 3) {
    const z = [at.getZ(i), at.getZ(i + 1), at.getZ(i + 2)];
    const side = z.every((v) => v > flat) ? 1 : z.every((v) => v < -flat) ? -1 : 0;
    if (side) for (let j = 0; j < 3; j++) normal.setXYZ(i + j, 0, 0, side);
  }
  return creased;
}

function shardGeometry(letters: Letter[]) {
  const rand = rng(252);
  const red = new THREE.Color(ENAMEL);
  const pink = new THREE.Color(PINK);
  const centers: THREE.Vector3[] = [];
  const parts = letters.flatMap((l) =>
    l.glyph.shards.map((rings) => {
      const g = new THREE.ExtrudeGeometry(toShape(rings, l), { depth: DEPTH, bevelEnabled: false });
      g.translate(0, 0, -DEPTH / 2);
      g.computeBoundingBox();
      const c = g.boundingBox!.getCenter(new THREE.Vector3());
      centers.push(c);
      const r = [rand(), rand(), rand(), rand()];
      const n = g.attributes.position!.count;
      const color = new Float32Array(n * 3);
      const aC = new Float32Array(n * 3);
      const aR = new Float32Array(n * 4);
      // Group 0 is the enamelled faces, group 1 the broken walls: pale inside.
      const faces = g.groups[0]!.count;
      for (let i = 0; i < n; i++) {
        (i < faces ? red : pink).toArray(color, i * 3);
        c.toArray(aC, i * 3);
        aR.set(r, i * 4);
      }
      g.setAttribute("color", new THREE.BufferAttribute(color, 3));
      g.setAttribute("aC", new THREE.BufferAttribute(aC, 3));
      g.setAttribute("aR", new THREE.BufferAttribute(aR, 4));
      g.deleteAttribute("uv");
      return g;
    }),
  );
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return { geometry: merged, centers };
}

/* Each shard is a pure function of uT, so scrolling back puts the letters together again. */
const SHARD_HEAD = /* glsl */ `
attribute vec3 aC;
attribute vec4 aR;
uniform float uT;
uniform vec2 uHit;
mat3 turn(vec3 a, float g) {
  float s = sin(g), c = cos(g), k = 1.0 - c;
  return mat3(
    k * a.x * a.x + c, k * a.x * a.y + a.z * s, k * a.x * a.z - a.y * s,
    k * a.x * a.y - a.z * s, k * a.y * a.y + c, k * a.y * a.z + a.x * s,
    k * a.x * a.z + a.y * s, k * a.y * a.z - a.x * s, k * a.z * a.z + c);
}
#include <common>`;
const SHARD_NORMAL = /* glsl */ `
float lag = min(length(aC.xy - uHit) * 0.022, 0.3);
float st = clamp((uT - lag) / (1.0 - lag), 0.0, 1.0);
float crack = smoothstep(0.0, 0.1, st);
float go = max(st - 0.1, 0.0) / 0.9;
float fly = go * go * (1.6 - 0.6 * go);
vec3 away = normalize(vec3((aC.xy - uHit) * 0.22 + (aR.xy - 0.5) * 1.5, 0.5 + aR.z * 1.5));
mat3 M = turn(normalize(aR.xyz - 0.5 + 0.001), crack * 0.07 * (aR.w - 0.3) + fly * (3.0 + aR.w * 9.0));
vec3 objectNormal = M * normal;`;
const SHARD_VERTEX = /* glsl */ `
vec3 transformed = M * (position - aC) + aC + away * (crack * 0.09 + fly * 30.0);
transformed.y -= go * go * 3.0;`;

class Breakable {
  readonly group = new THREE.Group();
  readonly centers: THREE.Vector3[];
  private readonly solid: THREE.Mesh;
  private readonly shards: THREE.Mesh;
  private readonly uT = { value: 0 };

  constructor(letters: Letter[], solid: THREE.Material, makeShard: () => THREE.Material, hit: THREE.Vector2) {
    this.solid = new THREE.Mesh(solidGeometry(letters), solid);
    this.solid.castShadow = true;
    const { geometry, centers } = shardGeometry(letters);
    this.centers = centers;
    const material = makeShard();
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uT = this.uT;
      shader.uniforms.uHit = { value: hit };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", SHARD_HEAD)
        .replace("#include <beginnormal_vertex>", SHARD_NORMAL)
        .replace("#include <begin_vertex>", SHARD_VERTEX);
    };
    this.shards = new THREE.Mesh(geometry, material);
    this.shards.frustumCulled = false;
    this.group.add(this.solid, this.shards);
  }

  set(t: number) {
    this.uT.value = t;
    this.solid.visible = t <= 0.001;
    this.shards.visible = t > 0.001 && t < 0.999;
  }

  dispose() {
    this.solid.geometry.dispose();
    this.shards.geometry.dispose();
    (this.shards.material as THREE.Material).dispose();
  }
}

/** Softboxes around the set: their reflections are what make the enamel look wet. */
function studio(renderer: THREE.WebGLRenderer, lite: boolean) {
  const set = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 16),
    new THREE.MeshBasicMaterial({ color: "#4a0509", side: THREE.BackSide }),
  );
  set.add(room);
  const lamp = (w: number, h: number, power: number, at: [number, number, number], tint = "#ffffff", roll = 0) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }),
    );
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    m.rotateZ(roll);
    set.add(m);
  };
  lamp(16, 3, 9, [0, 13, 6]);
  lamp(2.5, 14, 6, [-14, 2, 5], "#ffe3e0");
  lamp(5, 5, 4, [12, 5, 9], "#ffd0c8");
  // Slanted strips beside the camera: the streaks that slide over the flat faces.
  lamp(0.9, 26, 7, [-6.5, 0, 16], "#ffdfe0", -0.5);
  lamp(0.35, 26, 7, [-4.6, 0, 16], "#ffdfe0", -0.5);
  lamp(1.6, 26, 5, [6.5, 0, 16], "#ffc9cc", -0.5);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(set, 0.004, 0.1, 100, { size: lite ? 512 : 1024 });
  pmrem.dispose();
  set.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return target;
}

/** Draws each name on one row of a canvas; returns where it landed and how wide it is. */
function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, ink: string, weight: number) {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-martian") || "monospace";
  ctx.fontStretch = "condensed";
  const size = h * 0.5;
  ctx.font = `${weight} ${size}px ${family}`;
  const pad = h * 0.45;
  const natural = ctx.measureText(text).width;
  const k = Math.min(1, (w - pad * 2) / natural);
  ctx.save();
  ctx.translate(x + pad, y + h / 2);
  ctx.scale(k, 1);
  ctx.fillStyle = ink;
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, h * 0.03);
  ctx.restore();
  return natural * k + pad * 2;
}

function canvasTexture(w: number, h: number, ground: string, anisotropy: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return { ctx, texture };
}

const OPENING = { wide: ["YOUR CODE IS", "ABOUT TO BREAK."], tall: ["YOUR", "CODE IS", "ABOUT TO", "BREAK."] };
const CLOSING = { wide: ["FIX IT FIRST."], tall: ["FIX IT", "FIRST."] };

export async function createStage(canvas: HTMLCanvasElement, lite: boolean): Promise<Stage> {
  await document.fonts.ready;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1.5 : 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = !lite;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(TOMATO, 16, 58);
  const env = studio(renderer, lite);
  scene.environment = env.texture;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);

  const sun = new THREE.DirectionalLight("#fff1ee", 1.4);
  sun.position.set(-3.5, 6, 9);
  sun.castShadow = !lite;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 6, bottom: -6, near: 1, far: 24 });
  scene.add(sun);

  const wallMaterial = new THREE.ShadowMaterial({ color: MAROON, opacity: 0.55, fog: false });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 24), wallMaterial);
  wall.position.z = -DEPTH / 2 - 0.35;
  wall.receiveShadow = true;
  scene.add(wall);

  const gloss = { roughness: 0.32, metalness: 0 };
  const makeEnamel = (vertexColors: boolean) => {
    const color = vertexColors ? "#ffffff" : ENAMEL;
    return lite
      ? new THREE.MeshStandardMaterial({ ...gloss, roughness: 0.18, color, vertexColors })
      : new THREE.MeshPhysicalMaterial({ ...gloss, color, vertexColors, clearcoat: 1, clearcoatRoughness: 0.04 });
  };
  const enamel = makeEnamel(false);

  // The changes: one maroon slab each, textured from a shared sheet of names.
  const names = run.changes;
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const sheet = canvasTexture(2048, 4096, MAROON, aniso);
  const slabGeometry = new THREE.BoxGeometry(1, 1, 0.14);
  const uv = new Float32Array(names.length * 4);
  const widths = names.map((name, i) => {
    const cx = (i % 2) * 1024;
    const cy = Math.floor(i / 2) * 64;
    const w = label(sheet.ctx, name, cx, cy, 1024, 64, PINK, 500);
    uv.set([cx / 2048, 1 - (cy + 64) / 4096, w / 2048, 64 / 4096], i * 4);
    return (w / 64) * SLAB_H;
  });
  slabGeometry.setAttribute("aUv", new THREE.InstancedBufferAttribute(uv, 4));
  const side = new THREE.MeshStandardMaterial({ color: MAROON, roughness: 0.3 });
  const face = new THREE.MeshStandardMaterial({ map: sheet.texture, roughness: 0.35 });
  face.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "attribute vec4 aUv;\n#include <common>")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = aUv.xy + uv * aUv.zw;");
  };
  const slabs = new THREE.InstancedMesh(slabGeometry, [side, side, side, side, face, side], names.length);
  slabs.frustumCulled = false;
  scene.add(slabs);

  // The two that hit: pale, larger, and they stop in front of you.
  const hitSheet = canvasTexture(2048, 320, PINK, aniso);
  const hitSide = new THREE.MeshStandardMaterial({ color: "#c9384a", roughness: 0.3 });
  const hitFace = new THREE.MeshBasicMaterial({ map: hitSheet.texture, toneMapped: false, fog: true });
  const hitH = 1.05;
  let hitW = 0;
  const hits = run.hits.map((name, i) => {
    const w = label(hitSheet.ctx, name, 0, i * 160, 2048, 160, MAROON, 700);
    const g = new THREE.BoxGeometry((w / 160) * hitH, hitH, 0.5);
    const a = g.attributes.uv!;
    for (let v = 0; v < a.count; v++) a.setXY(v, (a.getX(v) * w) / 2048, 1 - (i + 1) / 2 + a.getY(v) / 2);
    hitW = Math.max(hitW, (w / 160) * hitH);
    const mesh = new THREE.Mesh(g, [hitSide, hitSide, hitSide, hitSide, hitFace, hitSide]);
    scene.add(mesh);
    return mesh;
  });

  let opening: Breakable | undefined;
  let closing: Breakable | undefined;
  let paths: { from: THREE.Vector3; to: THREE.Vector3; spin: THREE.Vector3; tilt: number }[] = [];
  let rows = { open: 0, end: 0 };
  let hitGap = 0.74;
  let key = "";

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h || key === `${w}x${h}`) return;
    key = `${w}x${h}`;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const viewH = 2 * HOME * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const viewW = viewH * camera.aspect;
    const tall = camera.aspect < 0.95;
    const width = viewW * (tall ? 0.86 : 0.88);

    for (const b of [opening, closing]) {
      if (b) scene.remove(b.group);
      b?.dispose();
    }
    const make = (lines: string[], height: number, hit: THREE.Vector2) => {
      const b = new Breakable(setType(lines, width, viewH * height), enamel, () => makeEnamel(true), hit);
      scene.add(b.group);
      return b;
    };
    // The blow lands on the word BREAK.
    opening = make(tall ? OPENING.tall : OPENING.wide, tall ? 0.54 : 0.6, new THREE.Vector2(tall ? 0 : width * 0.3, -1));
    closing = make(tall ? CLOSING.tall : CLOSING.wide, tall ? 0.34 : 0.4, new THREE.Vector2(0, 0));
    rows = { open: viewH * (tall ? 0.1 : 0.09), end: viewH * (tall ? 0.22 : 0.2) };

    const r = rng(9);
    const reach = Math.max(2.2, Math.min(viewW * 0.42, 7));
    paths = names.map((_, i) => ({
      from: opening!.centers[Math.floor(r() * opening!.centers.length)]!.clone(),
      to: new THREE.Vector3(
        (r() * 2 - 1) * reach,
        (i % 2 ? 1 : -1) * (0.75 + r() * 3.4),
        -9 - (i / names.length) * 66,
      ),
      spin: new THREE.Vector3(r() * 6 - 3, r() * 6 - 3, r() * 6 - 3),
      tilt: r() * 0.5 - 0.25,
    }));
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const fit = Math.min(1.2, (0.8 * 2 * tan * STOP * camera.aspect) / hitW);
    for (const hit of hits) hit.scale.setScalar(fit);
    hitGap = 0.74 * fit;
  }

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();

  function render({ scene: which, p, x, y }: StageState) {
    if (!opening || !closing) return;
    const open = which === "open";
    opening.group.visible = open;
    closing.group.visible = !open;
    slabs.visible = open && p > 0.04;
    scene.environmentRotation.set(y * 0.15, x * 0.5 + p * 1.2, 0);

    const t = open ? span(p, 0.04, 0.46) : 1 - span(p, 0.02, 0.5); // whole again by the time a link to #run lands
    const text = open ? opening : closing;
    text.set(t);
    text.group.position.y = open ? rows.open : rows.end;
    text.group.rotation.set(-y * 0.07, x * 0.1, 0);
    wallMaterial.opacity = 0.55 * (1 - span(t, 0, 0.12));
    wall.visible = !lite && wallMaterial.opacity > 0.01;

    const travel = open ? smooth(span(p, 0.26, 0.84)) : 0;
    const rest = HITS_Z + STOP;
    camera.position.set(x * 0.25, travel * -0.9 + y * -0.15, HOME + (rest - HOME) * travel);
    camera.rotation.set(0, 0, Math.sin(travel * Math.PI) * 0.12);

    if (open) {
      paths.forEach((path, i) => {
        const a = smooth(span(t, 0.1 + (i % 7) * 0.02, 0.75));
        const back = 1 - a;
        pos.lerpVectors(path.from, path.to, a);
        e.set(path.spin.x * back, path.spin.y * back, path.spin.z * back + path.tilt * 0.4);
        const s = Math.min(1, a * 3);
        scale.set(widths[i]! * s * a + 0.001, SLAB_H * s + 0.001, s + 0.001);
        m.compose(pos, q.setFromEuler(e), scale);
        slabs.setMatrixAt(i, m);
      });
      slabs.instanceMatrix.needsUpdate = true;
    }
    const land = smooth(span(p, 0.66, 0.9));
    hits.forEach((hit, i) => {
      hit.visible = open && p > 0.4;
      const dir = i ? -1 : 1;
      // They settle at an angle, so they stay objects and not a caption.
      hit.position.set(0, dir * (hitGap + (1 - land) * 1.6), HITS_Z + (1 - land) * dir * 4);
      hit.rotation.set(-0.22 * dir + (1 - land) * 0.9 * dir - y * 0.08, 0.2 * dir + (1 - land) * dir + x * 0.14, 0.035 * dir);
    });
    renderer.render(scene, camera);
  }

  resize();
  return {
    resize,
    render,
    dispose() {
      opening?.dispose();
      closing?.dispose();
      slabs.dispose();
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        for (const mat of [o.material].flat() as THREE.Material[]) mat.dispose();
      });
      sheet.texture.dispose();
      hitSheet.texture.dispose();
      env.dispose();
      renderer.dispose();
    },
  };
}
