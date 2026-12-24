import { surfaces } from "./surfaces";
import { lightScene } from "./lighting";
import { graphicsKey } from "./day";
import * as T from "three";
import { districtLife, districtLighting } from "./district";
import { geometry, venueMeshes, interior, recolor, seatFinish, seatPalette, rgb } from "./venues";
import themes, { accessType, scaleFor } from "./designs";
import { bayModel, chairModel, venueBowl } from "./venues";
import {
  groupSections,
  projectBoundary,
  sectionOverlay,
  type Section,
} from "./sections";
import { software } from "./software";
import { displayBoards, loadBoards } from "./boards";
import { ChairBatch, chairTransform } from "./chair-batch";
import { limitedGraphics, renderBudget } from "./render-budget";
import { code, type Seat, type Blocks } from "./model";
import { skyboxGallery } from "./skybox-gallery";
import type { VipBox } from "./vip";

type CameraPose = {
  size?: number;
  angle: number;
  tilt: number;
  zoom: number;
  x: number;
  y: number;
};
export type Pose = CameraPose & {
  gallery?: boolean;
  exterior?: boolean;
  focus?: number;
  overview?: CameraPose;
  aspect?: number;
};
export type Selection = {
  b: number;
  available: number;
  focused: boolean;
  seat?: Spot;
};
export type Spot = {
  q: Seat;
  b: number;
  id: string;
  bay?: boolean;
  open: boolean;
};
export const initial = (portrait = false): Pose => ({
  angle: portrait ? Math.PI / 2 : 0.35,
  tilt: portrait ? 0.51 : 0.65,
  zoom: 1,
  x: 0,
  y: 0,
});
const clamp = T.MathUtils.clamp;
let cached: Promise<T.BufferGeometry[]> | undefined;
export function prepare() {
  if (!cached) cached = Promise.all([geometry("open", 280), chairModel()]);
  cached.catch(() => {
    cached = undefined;
  });
  return cached;
}

// Lower detail version of the molded shell for long shots.
function distant(compact = false) {
  const points: number[] = [];
  const path = [
    [-0.23, 0.44, 0.195],
    [-0.17, 0.46, 0.22],
    [0.1, 0.44, 0.22],
    [0.16, 0.54, 0.218],
    [0.2, 0.89, 0.207],
    [0.205, 0.93, 0.17],
  ];
  if (compact) path.splice(1, 4, [-0.015, 0.485, 0.225]);
  for (let i = 1; i < path.length; i++) {
    const [y, z, w] = path[i - 1],
      [Y, Z, W] = path[i];
    points.push(-w, y, z, w, y, z, W, Y, Z, -w, y, z, W, Y, Z, -W, Y, Z);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return g;
}
function tint(g: T.BufferGeometry, c: number[]) {
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set(c, i);
  g.setAttribute("color", new T.BufferAttribute(colors, 3));
  return g;
}
function material(cutaway = false) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
 ${chairTransform}
 varying vec3 worldPos,normalDir,base,chairPoint;
 void main(){
 vec4 p=vec4(position,1.);
 chairPoint=position;
 base=color;
 normalDir=normal;
 #ifdef USE_INSTANCING
 mat4 seatTransform=chairMatrix();
 p=seatTransform*p;
 normalDir=mat3(seatTransform)*normal;
 #endif
 worldPos=p.xyz;
 gl_Position=projectionMatrix*modelViewMatrix*p;
 }`,
    fragmentShader: `
 ${cutaway ? "uniform float cutaway;" : ""}
 uniform bool daylight;
 #ifdef DISTRICT
 uniform sampler2D siteLight;
 #endif
 varying vec3 worldPos,normalDir,base,chairPoint;
 ${surfaces}
 void main(){
 ${cutaway ? "if(length(worldPos.xy)<cutaway) discard;" : ""}
 #ifdef USE_INSTANCING
   gl_FragColor=vec4(surface(worldPos,normalDir,base,chairPoint.z),1.);
   return;
 #endif
 #ifndef DISTRICT
   gl_FragColor=vec4(surface(worldPos,normalDir,base,-1.),1.);
 #else
 vec3 p=worldPos;
 vec3 ao=texture2D(siteLight,p.xy/610.+.5).rgb;
 float radius=max(abs(p.x),abs(p.y));
 float grain=texture2D(grit,p.xy*.033).r-.5;
 vec3 normal=normalize(normalDir);
 float facing=abs(dot(normal,normalize(vec3(-.47,-1.,.63))));
 bool ground=p.z<.04;
 vec3 albedo=ground?base*(.88+.24*grain):base;
 if(p.z<-.38) albedo=vec3(.41,.48,.43);
 float contact=ground?1.-.6*ao.g:1.;
 vec3 lit;
 vec3 sky;
 if(daylight){
   vec3 sun=mix(vec3(.54,.48,.39),vec3(.91,.52,.24),sunset);
   vec3 fill=mix(vec3(.58,.64,.73),vec3(.48,.34,.31),sunset);
   lit=albedo*(fill+sun*facing*(ground?1.-.86*ao.b:1.));
   sky=mix(vec3(.77,.88,.97),vec3(.96,.68,.46),sunset);
 }else{
   vec3 pool=vec3(1.,.7,.36)*ao.r;
   lit=albedo*(vec3(.21,.27,.39)*(.74+.33*facing)+pool);
   if(base.r>.97 && base.g>.77) lit=base*1.18;
   sky=vec3(.0353,.051,.098);
 }
 float fade=smoothstep(daylight?174.:220.,305.,radius);
 gl_FragColor=vec4(mix(lit*contact,sky,fade),1.);
 #endif
 }`,
  });
}

export function stadiumCamera(
  p: Pose,
  w: number,
  h: number,
  exteriorMix = Number(!!p.exterior),
) {
  const camera = new T.PerspectiveCamera(40, w / h, 100, 1200);
  camera.up.set(0, 0, 1);
  const size = p.size ?? 1;
  const radius = 375 * size,
    flat = radius * Math.sin(p.tilt);
  camera.position.set(
    Math.sin(p.angle) * flat,
    -Math.cos(p.angle) * flat,
    12 * size + radius * Math.cos(p.tilt),
  );
  camera.lookAt(0, 0, 12 * size);
  camera.updateMatrixWorld();
  // Fit the entire envelope in either orientation before zooming into physical seats.
  const sx = Math.abs(Math.sin(p.angle)),
    cx = Math.abs(Math.cos(p.angle));
  const halfWidth = 54 * cx + 34 * sx + 56,
    halfDepth =
      (34 * cx + 54 * sx + 56) * Math.cos(p.tilt) + 19 * Math.sin(p.tilt);
  const span =
    size *
    T.MathUtils.lerp(w < h ? 1.18 : 1.11, 1.47, exteriorMix) *
    Math.max(halfDepth, (halfWidth * h) / w);
  camera.fov = (2 * Math.atan(span / radius) * 180) / Math.PI;
  camera.setViewOffset(
    w,
    h,
    w * (0.5 + p.x - 0.5 / p.zoom),
    h * (0.5 + p.y + 0.047 * Math.sin(p.tilt) - 0.5 / p.zoom),
    w / p.zoom,
    h / p.zoom,
  );
  camera.updateProjectionMatrix();
  return camera;
}
export function indexSeats(blocks: Blocks, sold: string[]) {
  const reserved = new Set(sold);
  return Object.entries(blocks).flatMap(([b, seats]) =>
    seats.map((q) => {
      const id = b + "-" + code(q);
      return {
        b: +b,
        q,
        id,
        bay: accessType(+b, code(q)) === "Wheelchair space",
        open: Boolean(q[6] && !reserved.has(id)),
      };
    }),
  );
}
// Skip entire sections outside the camera. Pad in stadium metres to retain
// chairs whose selection area crosses the viewport edge.
export function sectionCandidates(sections: Map<number, Section>) {
  const p = new T.Vector3();
  const banks = Array.from(sections.values(), ({ seats }) => {
    const bounds = new T.Box3();
    for (const { q, bay } of seats) {
      bounds.expandByPoint(p.set(q[2], q[3], q[4] + (bay ? 0.05 : 0.54)));
    }
    return { bounds: bounds.expandByScalar(1.5), seats };
  });
  const frustum = new T.Frustum(), matrix = new T.Matrix4();
  return (camera: T.PerspectiveCamera) => {
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix);
    const result: Spot[] = [];
    for (const bank of banks) {
      if (frustum.intersectsBox(bank.bounds)) result.push(...bank.seats);
    }
    return result;
  };
}

export function projectChairs(
  camera: T.PerspectiveCamera,
  spots: Spot[],
  w: number,
  h: number,
) {
  const matrix = new T.Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse,
  );
  const out: { s: Spot; x: number; y: number; scale: number }[] = [];
  const p = new T.Vector3();
  const f = (h * camera.projectionMatrix.elements[5]) / 2;
  for (const s of spots) {
    const q = s.q;
    p.set(q[2], q[3], q[4] + (s.bay ? 0.05 : 0.54));
    const scale = f / p.distanceTo(camera.position);
    p.applyMatrix4(matrix);
    if (p.z < -1 || p.z > 1) continue;
    const x = (p.x + 1) * w * 0.5,
      y = (1 - p.y) * h * 0.5;
    if (x < -scale || x > w + scale || y < -scale || y > h + scale) continue;
    out.push({ s, x, y, scale });
  }
  return out;
}
type Chairs = ReturnType<typeof projectChairs>;
export function pick(list: Chairs, x: number, y: number) {
  let best = Infinity,
    choice: Chairs[number] | undefined;
  for (const p of list) {
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < best && d < Math.max(4.5, p.scale * 0.5) ** 2) {
      choice = p;
      best = d;
    }
  }
  return choice;
}

// Keep the camera aim independent of screen size and magnification.
function bounds(section: Section, pose: CameraPose, w: number, h: number) {
  const wide = { ...pose, x: 0, y: 0, zoom: 1 };
  const points = projectBoundary(section, stadiumCamera(wide, w, h), w, h);
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const l = Math.min(...xs),
    r = Math.max(...xs),
    t = Math.min(...ys),
    b = Math.max(...ys);
  return {
    x: (l + r) / 2 / w - 0.5,
    y: (t + b) / 2 / h - 0.5,
    width: (r - l) / w,
    height: (b - t) / h,
  };
}

export function sectionPose(section: Section, w: number, h: number) {
  const pose = {
    size: scaleFor(Math.floor(section.b / 1000)),
    angle: section.angle,
    tilt: 0.78,
    x: 0,
    y: 0,
    zoom: 1,
  };
  const { x, y, width, height } = bounds(section, pose, w, h);
  const marginX = Math.min(34 / w, 0.045),
    marginY = Math.min(84 / h, 0.2);
  return {
    ...pose,
    x,
    y,
    zoom: Math.min((1 - 2 * marginX) / width, (1 - 2 * marginY) / height),
    width,
    height,
  };
}

// Track the section on screen while the stadium rotates beneath the camera.
// Logarithmic zoom and a smoothstep time curve ease both ends of the flight.
export function cameraPath(
  from: CameraPose,
  to: CameraPose,
  section: Section | undefined,
  w: number,
  h: number,
) {
  const delta = to.angle - from.angle;
  const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
  const a = section && bounds(section, from, w, h);
  const b = section && bounds(section, to, w, h);
  return (t: number): CameraPose => {
    const u = t * t * (3 - 2 * t);
    const v = to.zoom > from.zoom ? 1 - (1 - u) ** 2 : u ** 2;
    const pose = {
      size: from.size,
      angle: from.angle + turn * v,
      tilt: T.MathUtils.lerp(from.tilt, to.tilt, v),
      zoom: from.zoom * (to.zoom / from.zoom) ** u,
      x: T.MathUtils.lerp(from.x, to.x, u),
      y: T.MathUtils.lerp(from.y, to.y, u),
    };
    if (section && a && b) {
      const mid = bounds(section, pose, w, h);
      for (const key of ["x", "y"] as const) {
        const start = (from[key] - a[key]) * from.zoom,
          end = (to[key] - b[key]) * to.zoom;
        pose[key] = mid[key] + T.MathUtils.lerp(start, end, u) / pose.zoom;
      }
    }
    return pose;
  };
}

export async function stadium(
  canvas: HTMLCanvasElement,
  spots: Spot[],
  pose: Pose,
  selected: string[],
  signal: AbortSignal,
  onSeat: (s: Spot) => void,
  highlight: (x: number, y: number, size: number, open: boolean) => void,
  layer: HTMLCanvasElement,
  describe: (selection: Selection | null) => void,
  fixture = 0,
  setExterior: (v: boolean) => void = () => {},
  heat?: { palette: string[]; bands: Record<number,number> },
  suites?: { boxes: VipBox[]; element: HTMLElement },
) {
  const [[base, chair], [shell, roof, district], strip] = await Promise.all([
    fixture >= 5 ? Promise.all([venueBowl(fixture), chairModel(fixture)]) : prepare(),
    venueMeshes(fixture),
    fixture >= 5 ? loadBoards() : undefined,
  ]);
  if (signal.aborted) return;
  const theme = themes[fixture],
    bowl = fixture >= 5 ? base : interior(base, theme);
  const firstView =
    !heat && fixture >= 5 && !pose.size && !pose.focus && !pose.exterior;
  pose.size = scaleFor(fixture);
  const sections = groupSections(spots);
  const candidates = sectionCandidates(sections);
  // Use the projected outline to pick whole banks from the aerial view.
  // Only one anchor per section is needed for keyboard navigation at this scale.
  const anchors = Array.from(
    sections.values(),
    ({ seats }) => seats[Math.floor(seats.length / 2)],
  );
  const overlay = sectionOverlay(layer, sections, heat);
  const limited = limitedGraphics();
  const context = canvas.getContext("webgl2", {
    preserveDrawingBuffer: !!strip,
    antialias: !limited,
    alpha: false,
  });
  const renderer = context
    ? new T.WebGLRenderer({ canvas, context, antialias: !limited })
    : software(canvas);
  const render = displayBoards(renderer, fixture, strip, signal);

  const scene = new T.Scene(),
    shade = material();
  const gallery = suites && skyboxGallery(suites.boxes, suites.element);
  const pavilion = gallery && new T.Mesh(gallery.geometry, shade);
  if (pavilion) scene.add(pavilion);
  else delete pose.gallery;
  function galleryPose() {
    const target = { ...initial(), size: pose.size, angle: 0, tilt: 1.19 };
    const cam = stadiumCamera(target, width, height);
    const projected = gallery!.bounds.clone().applyMatrix4(
      new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    );
    const center = projected.getCenter(new T.Vector3());
    const span = projected.getSize(new T.Vector3());
    const zoom = Math.min(1.81 / span.x, 0.82 / span.y);
    return { ...target, x: center.x/2, y: -center.y/2 + 0.066/zoom, zoom };
  }
  scene.background = new T.Color(0x090d19);
  lightScene(scene, shade, signal, draw, fixture, context);
  const plaza = tint(
    new T.PlaneGeometry(1500, 1500).translate(0, 0, -0.52),
    [0.063, 0.073, 0.106],
  );
  // Retract the canopy radially during the transition to the booking map.
  // Share light uniforms with the bowl, including its asynchronously loaded textures.
  const skin = context && fixture >= 5 ? material(true) : shade;
  if (skin !== shade) {
    skin.uniforms = { ...shade.uniforms, cutaway: { value: 0 } };
    signal.addEventListener("abort", () => skin.dispose(), { once: true });
  }
  // Classify by mesh. A radial shader switch bisected the broad canopy
  // and split the exterior paving into two differently lit rings.
  const outside = context ? material() : shade;
  if (outside !== shade) {
    outside.defines = { DISTRICT: 1 };
    const siteLight = districtLighting(district);
    outside.uniforms = { ...shade.uniforms, siteLight: { value: siteLight } };
    signal.addEventListener("abort", () => {
      siteLight.dispose();
      outside.dispose();
    }, { once: true });
  }
  const facade = new T.Mesh(shell, skin);
  const canopy = new T.Mesh(roof, skin),
    surroundings = new T.Mesh(district, outside);
  scene.add(
    facade,
    new T.Mesh(plaza, outside),
    new T.Mesh(bowl, shade),
    surroundings,
    canopy,
  );
  const picked = new Set(selected);
  const matrix = new T.Matrix4();
  const detailLimit = 3700;
  function detail(source: T.BufferGeometry, color: string) {
    const g = fixture >= 5 && source === chair
      ? recolor(source, { 0x2454aa: color })
      : tint(source.clone(), rgb(color));
    const mesh = new T.InstancedMesh(g, shade, detailLimit);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  }
  function fill(batch: ChairBatch, seats: Spot[]) {
    for (let i = 0; i < seats.length; i++) batch.place(i, seats[i].q);
    batch.commit(seats.length);
  }
  const simple = distant(fixture >= 5);
  if (fixture === 8) simple.scale(1.12, 1.28, 1.02);
  // Color and availability are independent. Each chair belongs to exactly
  // one rendering batch, even when picked or unavailable.
  const bay = bayModel();
  const palette = heat?.palette ?? seatPalette(fixture);
  const blocked = palette.length, bayIndex = blocked + 2;
  const buckets: Spot[][] = Array.from({ length: blocked + 4 }, () => []);
  const bucket = new Map<Spot, number>();
  function group(s: Spot) {
    if (heat) return heat.bands[s.b] ?? 0;
    if (s.bay) return s.open ? bayIndex : bayIndex + 1;
    return !s.open
      ? blocked
      : picked.has(s.id)
        ? blocked + 1
        : seatFinish(fixture, s.b, s.q);
  }
  for (const s of spots) {
    const index = group(s);
    buckets[index].push(s);
    bucket.set(s, index);
  }
  function overviewBatch(i: number, hex: string) {
    const source = i >= bayIndex ? bay : simple;
    const batch = new ChairBatch(tint(source.clone(), rgb(hex)), shade, buckets[i].length + 128, !!context);
    fill(batch, buckets[i]);
    scene.add(batch.mesh);
    return batch;
  }
  const groups = [
    ...palette,
    fixture === 2 ? "#55596b" : "#232839",
    "#30faff",
    "#14bfe8",
    "#232839",
  ].map((hex, i) => ({
    hex,
    small: overviewBatch(i, hex),
    full: detail(i >= bayIndex ? bay : chair, hex),
  }));
  // Detailed geometry is instanced only for visible seats at close range.
  let width = 0,
    height = 0,
    visible: Chairs = [],
    raf = 0,
    flight = 0;
  let fitted: ReturnType<typeof sectionPose> | undefined;
  function fitSection(section: Section) {
    const target = sectionPose(section, width, height);
    if (gallery?.rooms.some(r => r.block === section.b)) {
      // Reserve space for all three shortcuts without covering real seats.
      const top = Math.min(84, height * 0.2);
      const bottom = Math.min(width <= 760 && height > 480 ? 210 : 160, height * 0.36);
      target.zoom = Math.min(target.zoom, (1 - (top + bottom) / height) / target.height);
      target.y += (bottom - top) / (2 * height * target.zoom);
    }
    return target;
  }
  let pointed: Chairs[number] | undefined;
  let camera: T.PerspectiveCamera,
    closeRange = false;
  const ray = new T.Raycaster();
  let sectionPicking = false;
  const probe = new T.Mesh(simple, shade);
  function chairAt(x: number, y: number) {
    if (pose.exterior || pose.gallery) return;
    const center = sectionPicking ? undefined : pick(visible, x, y);
    if (!pose.focus) {
      if (center) return center;
      // At high magnification the aisle between rows is wider than the seat hit radius.
      const b = overlay.sectionAt(x, y);
      if (!b) return;
      const anchor = visible.find((p) => p.s.b === b);
      if (anchor || !sectionPicking) return anchor;
      return projectChairs(camera, sections.get(b)!.seats, width, height)[0];
    }
    ray.setFromCamera(
      new T.Vector2((x / width) * 2 - 1, 1 - (y / height) * 2),
      camera,
    );
    let candidate: Chairs[number] | undefined,
      d = Infinity;
    for (const p of visible) {
      if (
        Math.abs(p.x - x) > p.scale * 0.8 ||
        Math.abs(p.y - y) > p.scale * 0.8
      )
        continue;
      const q = p.s.q;
      probe.geometry = p.s.bay ? bay : closeRange ? chair : simple;
      probe.matrixWorld.makeRotationZ(q[5]).setPosition(q[2], q[3], q[4]);
      const result = ray.intersectObject(probe, false)[0];
      if (result && result.distance < d) {
        d = result.distance;
        candidate = p;
      }
    }
    return candidate ?? center;
  }
  function mark(hit?: Chairs[number], force = false) {
    if (pose.gallery) return;
    const previous = pointed;
    pointed = hit;
    canvas.style.cursor = hit ? "pointer" : "grab";
    if (!force && (pose.focus ? previous === hit : previous?.s.b === hit?.s.b))
      return;
    const b = pose.focus ?? hit?.s.b;
    if (!pose.focus && !pose.exterior && !pose.gallery) overlay.hover(b);
    if (pose.focus && hit)
      highlight(hit.x, hit.y, Math.max(10, hit.scale * 0.63), hit.s.open);
    else highlight(0, 0, 0, true);
    describe(
      b
        ? {
            b,
            available: sections.get(b)!.available,
            focused: !!pose.focus,
            seat: pose.focus ? hit?.s : undefined,
          }
        : null,
    );
  }
  let street:ReturnType<typeof districtLife>|undefined;
  const refreshStreet = () => {
    if(!signal.aborted && pose.exterior && !flight && !raf) raf=requestAnimationFrame(draw);
  };
  let exteriorMix = Number(!!pose.exterior);
  function draw() {
    raf = 0;
    if (!flight) exteriorMix = Number(!!pose.exterior);
    const cam = (camera = stadiumCamera(pose, width, height, exteriorMix));
    if (pavilion && gallery) {
      pavilion.visible = !pose.exterior && (!pose.focus || !!pose.gallery) && exteriorMix < 0.25;
      gallery.project(cam, width, height,
        flight || pose.exterior ? "hidden" : pose.gallery ? "detail" : !pose.focus ? "map"
        : gallery.rooms.some(room => room.block === pose.focus) ? "section" : "hidden");
    }
    const openRoof = fixture === 8 && !pose.focus;
    if (skin !== shade)
      skin.uniforms.cutaway.value = openRoof
        ? 0
        : (1 - T.MathUtils.smoothstep(exteriorMix, 0, 0.7)) * 205;
    canopy.visible = exteriorMix > (skin !== shade ? 0 : 0.3) || openRoof;
    facade.visible = fixture < 5 || exteriorMix > (skin !== shade ? 0 : 0.3);
    surroundings.visible = !pose.focus || !!flight;
    const tier = shade.uniforms.quality.value;
    if (pose.exterior && fixture >= 5 && context && tier > 1)
      street ??= districtLife(scene, fixture, signal, refreshStreet);
    street?.(exteriorMix > 0.3, tier);
    sectionPicking = fixture >= 5 && !pose.focus && pose.zoom <= 3;
    const all =
      pose.exterior || (flight && pose.zoom < 3)
        ? []
        : projectChairs(
            cam,
            sectionPicking ? anchors : candidates(cam),
            width,
            height,
          );
    visible = pose.focus ? all.filter((p) => p.s.b === pose.focus) : all;
    const close = (closeRange =
      !pose.exterior &&
      all.length < (context ? detailLimit : pose.focus ? 2400 : 650) &&
      pose.zoom > 3);
    for (const group of groups) {
      group.small.mesh.visible = !close;
      group.full.visible = close;
      group.full.count = 0;
    }
    if (close) {
      for (const { s } of all) {
        const mesh = groups[bucket.get(s)!].full,
          q = s.q;
        mesh.setMatrixAt(
          mesh.count++,
          matrix.makeRotationZ(q[5]).setPosition(q[2], q[3], q[4]),
        );
      }
      for (const group of groups) group.full.instanceMatrix.needsUpdate = true;
    }
    render(scene, cam, !!flight, !pose.exterior);
    if (pose.gallery) overlay.clear();
    else if (!flight && !pose.exterior)
      overlay.update(cam, width, height, pose.focus, visible);
  }
  function schedule() {
    mark();
    if (fitted) {
      // Keep the selected section under the viewport even while panning.
      const range = 0.5 * (1 / fitted.zoom - 1 / pose.zoom);
      const rx = Math.min(range, fitted.width * 0.46),
        ry = Math.min(range, fitted.height * 0.46);
      pose.x = clamp(pose.x, fitted.x - rx, fitted.x + rx);
      pose.y = clamp(pose.y, fitted.y - ry, fitted.y + ry);
    } else {
      pose.x = clamp(pose.x, -0.5, 0.5);
      pose.y = clamp(pose.y, -0.5, 0.5);
    }
    if (!raf) raf = requestAnimationFrame(draw);
  }
  let destination: CameraPose | undefined;
  let reveal = false;
  function skipReveal() {
    if (!reveal || !destination) return;
    cancelAnimationFrame(flight);
    flight = 0;
    Object.assign(pose, destination);
    destination = undefined;
    reveal = false;
    draw();
  }
  function moveTo(target: CameraPose, section?: Section) {
    cancelAnimationFrame(raf);
    cancelAnimationFrame(flight);
    flight = raf = 0;
    pointed = undefined;
    highlight(0, 0, 0, true);
    describe(null);
    canvas.style.cursor = "grab";
    overlay.clear();
    function finish() {
      flight = 0;
      destination = undefined;
      reveal = false;
      Object.assign(pose, target);
      draw();
      mark(undefined, true);
    }
    if (
      !context ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      finish();
      return;
    }
    destination = target;
    const path = cameraPath({ ...pose }, target, section, width, height);
    const start = performance.now(),
      startMix = exteriorMix;
    function frame(time: number) {
      const t = clamp(
        (time - start) / (reveal ? 1750 : section ? 980 : 820),
        0,
        1,
      );
      if (t >= 1) {
        finish();
        return;
      }
      Object.assign(pose, path(t));
      exteriorMix = T.MathUtils.lerp(
        startMix,
        Number(!!pose.exterior),
        t * t * (3 - 2 * t),
      );
      draw();
      flight = requestAnimationFrame(frame);
    }
    flight = requestAnimationFrame(frame);
  }
  function choose(hit?: Chairs[number]) {
    if (!hit || flight || pose.gallery) return;
    if (pose.focus) {
      if (hit.s.b === pose.focus) onSeat(hit.s);
      return;
    }
    const { x, y, angle, tilt, zoom } = pose;
    pose.overview = { x, y, angle, tilt, zoom, size: pose.size };
    pose.aspect = width / height;
    pose.focus = hit.s.b;
    fitted = fitSection(sections.get(pose.focus)!);
    moveTo(fitted, sections.get(pose.focus));
  }
  function showGallery() {
    skipReveal();
    if (!gallery || pose.gallery || pose.exterior || flight) return;
    const { x, y, angle, tilt, zoom, size } = pose;
    if (!pose.focus) pose.overview = { x, y, angle, tilt, zoom, size };
    pose.gallery = true;
    moveTo(galleryPose());
  }
  function exterior() {
    skipReveal();
    if (pose.focus || flight) return;
    if (pose.exterior) {
      overview();
      return;
    }
    const { x, y, angle, tilt, zoom } = pose;
    pose.overview = { x, y, angle, tilt, zoom, size: pose.size };
    pose.exterior = true;
    setExterior(true);
    moveTo({ angle, tilt: 1.05, x: 0, y: 0, zoom: 1 });
  }
  function overview(reset = false) {
    skipReveal();
    const returnToSection = pose.gallery && !reset && pose.focus;
    delete pose.gallery;
    if (returnToSection) {
      fitted = fitSection(sections.get(returnToSection)!);
      moveTo(fitted);
      return;
    }
    if (pose.exterior) {
      delete pose.exterior;
      setExterior(false);
    }
    const target = (!reset && pose.overview) || initial(width < height);
    const section = pose.focus ? sections.get(pose.focus) : undefined;
    delete pose.focus;
    delete pose.overview;
    delete pose.aspect;
    fitted = undefined;
    moveTo(target, section);
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    const changed = !!width;
    width = w;
    height = h;
    if (destination) {
      cancelAnimationFrame(flight);
      flight = 0;
      Object.assign(pose, destination);
      destination = undefined;
      reveal = false;
    }
    if (pose.gallery) {
      Object.assign(pose, galleryPose());
      if (changed) pose.overview = initial(width < height);
    } else if (pose.focus) {
      fitted = fitSection(sections.get(pose.focus)!);
      if (
        changed ||
        pose.aspect !== width / height ||
        pose.zoom < fitted.zoom
      ) {
        Object.assign(pose, fitted);
        pose.aspect = width / height;
        pose.overview = initial(width < height);
      }
    }
    resolution();
    mark(undefined,true);
  }
  function resolution(){
    renderer.setPixelRatio(renderBudget(width, height, devicePixelRatio, fixture >= 5 ? 1.6 : 2, limited, false, shade.uniforms.quality.value));
    renderer.setSize(width, height, false);
    draw();
  }
  window.addEventListener(graphicsKey, resolution, { signal });
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  if (
    firstView &&
    context &&
    shade.uniforms.quality.value > 1 &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const target = { ...pose };
    pose.angle -= 0.54;
    pose.tilt = 1.08;
    pose.exterior = true;
    resize();
    delete pose.exterior;
    reveal = true;
    moveTo(target);
  } else resize();
  function zoom(factor: number, x = width / 2, y = height / 2) {
    skipReveal();
    if (flight) return;
    if (pose.gallery) {
      if (factor < 1) overview();
      return;
    }
    const z = pose.zoom,
      min = fitted?.zoom ?? 1;
    pose.zoom = clamp(
      z * factor,
      min,
      pose.exterior ? 3 : Math.max(38, 11000 / width, min * 3),
    );
    pose.x += (x / width - 0.5) * (1 / z - 1 / pose.zoom);
    pose.y += (y / height - 0.5) * (1 / z - 1 / pose.zoom);
    if (pose.zoom === 1) pose.x = pose.y = 0;
    schedule();
  }
  function position(e: PointerEvent | WheelEvent) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  canvas.onwheel = (e) => {
    e.preventDefault();
    const p = position(e);
    zoom(
      Math.exp(-clamp(e.deltaY * (e.deltaMode ? 15 : 1), -120, 120) * 0.005),
      p.x,
      p.y,
    );
  };
  const pointers = new Map<number, { x: number; y: number }>();
  let moved = false;
  canvas.onpointerdown = (e) => {
    skipReveal();
    if (e.button !== 0 || flight || pose.gallery) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, position(e));
    moved = pointers.size > 1;
  };
  canvas.onpointermove = (e) => {
    if (flight) return;
    const p = position(e),
      prev = pointers.get(e.pointerId);
    if (!prev) {
      if (!raf) mark(chairAt(p.x, p.y));
      return;
    }
    const dx = p.x - prev.x,
      dy = p.y - prev.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    if (pointers.size === 2) {
      const other = [...pointers.values()].find((q) => q !== prev)!;
      zoom(
        Math.hypot(p.x - other.x, p.y - other.y) /
          Math.max(1, Math.hypot(prev.x - other.x, prev.y - other.y)),
        (p.x + other.x) / 2,
        (p.y + other.y) / 2,
      );
    } else if (pose.zoom === 1) {
      pose.angle -= dx * 0.006;
      pose.tilt = clamp(
        pose.tilt + dy * 0.004,
        0.02,
        pose.exterior ? 1.29 : 0.79,
      );
    } else {
      pose.x -= dx / width / pose.zoom;
      pose.y -= dy / height / pose.zoom;
    }
    pointers.set(e.pointerId, p);
    schedule();
    canvas.style.cursor = "grabbing";
  };
  canvas.onpointerup = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    canvas.style.cursor = "grab";
    if (moved) return;
    if (raf) {
      cancelAnimationFrame(raf);
      draw();
    }
    const { x, y } = position(e);
    choose(chairAt(x, y));
  };
  canvas.onpointerleave = () => mark();
  canvas.onpointercancel = (e) => {
    moved = true;
    pointers.delete(e.pointerId);
  };
  canvas.onkeydown = (e) => {
    skipReveal();
    if (flight || pose.gallery) return;
    if (e.key === "Enter" && pointed) {
      e.preventDefault();
      choose(pointed);
      return;
    }
    if (e.key === "=" || e.key === "+") zoom(1.6);
    if (e.key === "-") zoom(0.625);
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft"),
      dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
    if (pose.exterior) {
      pose.angle -= dx * 0.16;
      pose.tilt = clamp(pose.tilt + dy * 0.1, 0.02, 1.29);
      schedule();
      return;
    }
    const x = pointed?.x ?? width / 2,
      y = pointed?.y ?? height / 2;
    let best = Infinity,
      target: Chairs[number] | undefined;
    for (const p of visible) {
      const a = p.x - x,
        b = p.y - y;
      if (pointed && dx * a + dy * b < 0.2) continue;
      if (!pose.focus && pointed?.s.b === p.s.b) continue;
      const score = a * a + b * b + 3 * (a * dy - b * dx) ** 2;
      if (score < best) {
        best = score;
        target = p;
      }
    }
    if (target) mark(target);
  };
  signal.addEventListener("abort", () => {
    ro.disconnect();
    cancelAnimationFrame(flight);
    if (destination) Object.assign(pose, destination);
    cancelAnimationFrame(raf);
    canvas.onpointerdown =
      canvas.onpointermove =
      canvas.onpointerup =
      canvas.onpointerleave =
      canvas.onpointercancel =
      canvas.onwheel =
      canvas.onkeydown =
        null;
    for (const { small, full } of groups) {
      small.dispose();
      full.geometry.dispose();
      full.dispose();
    }
    simple.dispose();
    gallery?.geometry.dispose();
    bay.dispose();
    shade.dispose();
    for (const g of [plaza, bowl, shell, roof, district]) g.dispose();
    renderer.dispose();
  });
  // A stock event only changes chair colors and section counts. Keep the camera,
  // renderer, loaded geometry and in-progress gestures alive across updates.
  function availability(sold: string[], bands?: Record<number,number>) {
    if (heat && bands) heat.bands = bands;
    const reserved = new Set(sold);
    const changed = new Set<number>();
    for (const s of spots) {
      const open = Boolean(s.q[6] && !reserved.has(s.id));
      if (open === s.open && (!bands || bucket.get(s) === group(s))) continue;
      changed.add(bucket.get(s)!);
      s.open = open;
      if (!heat) sections.get(s.b)!.available += open ? 1 : -1;
      const next = group(s);
      bucket.set(s, next);
      changed.add(next);
    }
    if (!changed.size) return;
    for (const i of changed) buckets[i].length = 0;
    for (const s of spots) {
      const i = bucket.get(s)!;
      if (changed.has(i)) buckets[i].push(s);
    }
    for (const index of changed) {
      const g = groups[index],
        seats = buckets[index];
      if (g.small.capacity < seats.length) {
        scene.remove(g.small.mesh);
        g.small.dispose();
        g.small = overviewBatch(index, g.hex);
      } else fill(g.small, seats);
    }
    if (!flight) {
      mark(pointed, true);
      if (!raf) raf = requestAnimationFrame(draw);
    }
  }
  return {
    availability,
    showGallery,
    activity(blocks: number[]) {
      if (!heat) return;
      overlay.activity(blocks);
      if (!flight) mark(pointed, true);
    },
    zoom(factor: number) {
      if (fitted && factor < 1 && pose.zoom <= fitted.zoom) overview();
      else zoom(factor);
    },
    exterior,
    overview: () => overview(),
    reset: () => overview(true),
  };
}
