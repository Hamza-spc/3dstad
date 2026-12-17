import { createWalk, seatEye, type Walk } from "./walk";
import { entrance, openGate } from "./entrance";
import { software } from "./software";
import { displayBoards, loadBoards } from "./boards";
import * as T from "three";
import { code, type Blocks, type Seat } from "./model";

import themes, { accessType } from "./designs";
import { bayModel, chairModel, venueBowl } from "./venues";
import { geometry, accent, recolor, interior, venueMeshes } from "./venues";
let pending: Promise<[T.BufferGeometry, T.BufferGeometry]> | undefined;
export function preload() {
  if (!pending) pending = Promise.all([geometry("bowl", 280), chairModel()]);
  pending.catch(() => {
    pending = undefined;
  });
  return pending;
}
export type WalkProgress = {
  seconds: number;
  duration: number;
  phase: string;
  paused: boolean;
};
export type ViewControls = {
  start: (block: number, report: (state: WalkProgress | null) => void) => void;
  toggle: () => void;
  seek: (seconds: number) => void;
  finish: () => void;
};
export async function viewer(
  canvas: HTMLCanvasElement,
  seat: Seat,
  blocks: Blocks,
  abort: AbortSignal,
  marker?: HTMLElement | null,
  fixture = 0,
): Promise<ViewControls | undefined> {
  const [[base, chair], [, roof], strip] = await Promise.all([
    fixture >= 5 ? Promise.all([venueBowl(fixture), chairModel()]) : preload(),
    venueMeshes(fixture),
    fixture >= 5 ? loadBoards() : undefined,
  ]);
  if (abort.aborted) return;
  const theme = themes[fixture],
    bowl = fixture >= 5 ? base : interior(base, theme);
  const context = canvas.getContext("webgl2", {
    preserveDrawingBuffer: !!strip,
    antialias: true,
    alpha: false,
  });
  const renderer = context
    ? new T.WebGLRenderer({
        canvas,
        context,
        antialias: true,
        alpha: false,
      })
    : software(canvas);
  const render = displayBoards(renderer, fixture, strip, abort);
  renderer.setPixelRatio(Math.min(1.55, devicePixelRatio));
  const scene = new T.Scene();
  scene.background = new T.Color(0x080d1b);
  const eye = seatEye(seat);
  const camera = new T.PerspectiveCamera(55, 1, 0.08, 450);
  camera.up.set(0, 0, 1);
  camera.position.copy(eye);
  const shade = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
 varying vec3 tint,loc,n;
 void main(){
 vec4 p=vec4(position,1.);
 n=normal;
 #ifdef USE_INSTANCING
 p=instanceMatrix*p;
 n=mat3(instanceMatrix)*normal;
 #endif
 tint=color;loc=p.xyz;
 gl_Position=projectionMatrix*modelViewMatrix*p;
 }`,
    fragmentShader: `
 varying vec3 tint,loc,n;
 void main(){
 vec3 c=tint;
 float radius=length(loc.xy/vec2(65.,42.));
 float diffuse=.66+.32*abs(dot(normalize(n),normalize(vec3(-.35,.42,.95))));
 if(loc.z<.02 && c.g>c.r){c*=.89+.26*exp(-1.5*radius*radius);c+=.045*fract(sin(dot(floor(loc.xy*185.),vec2(18.31,12.44)))*441.54);}
 else if(c.r>.88 && c.g<.24)c*=vec3(.94,.83,1.);
 else if(c.r>.95 && c.b>.84)c=vec3(.99);
 else {
  float light=.84+.18*cos(loc.x*.11+loc.y*.04)+.12*cos(loc.y*.18);
  c*=diffuse*light;
  #ifdef USE_INSTANCING
   c*=.82+.22*abs(n.z)+.1*abs(n.x);
  #endif
  c+=.035*max(0.,n.z);
 }
 gl_FragColor=vec4(c,1.);
 }`,
  });
  const stands = new T.Mesh(bowl, shade);
  scene.add(stands, new T.Mesh(roof, shade));
  const seats: Seat[] = [];
  const accents: number[] = [];
  const bays: Seat[] = [];
  for (const [block, list] of Object.entries(blocks)) {
    for (const q of list) {
      if (Math.hypot(q[2] - seat[2], q[3] - seat[3]) < 0.1) continue;
      if (accessType(Number(block), code(q)) === "Wheelchair space") {
        bays.push(q);
        continue;
      }
      seats.push(q);
      accents.push(Number(accent(fixture, Number(block), q)));
    }
  }
  const proxy =
    seats.length > 35000
      ? new T.PlaneGeometry(0.455, 0.62)
          .rotateX(Math.PI / 2)
          .translate(0, 0.12, 0.6)
      : new T.BoxGeometry(0.435, 0.24, 0.55).translate(0, 0.05, 0.62);
  const colors = new Float32Array(proxy.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([0.16, 0.36, 0.72], i);
  proxy.setAttribute("color", new T.BufferAttribute(colors, 3));
  function add(geo: T.BufferGeometry, capacity: number) {
    const mesh = new T.InstancedMesh(geo, shade, capacity);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }
  // Follow the moving eye with the detailed chair meshes. Use precomputed
  // transforms to avoid rebuilding the entire stadium on each frame.
  const groups = [theme.primary, theme.secondary].map((color, k) => {
    const count = accents.filter((v) => v === k).length;
    return {
      // A 13 m detail radius covers a small fraction of even the largest bowl.
      full: add(recolor(chair, { 0x2454aa: color }), Math.min(count, 3000)),
      distant: add(recolor(proxy, { 0x295cb8: color }), count),
    };
  });
  const transforms = new Float32Array(seats.length * 16);
  const matrix = new T.Matrix4();
  const platforms = add(bayModel(), bays.length);
  bays.forEach((q, i) =>
    platforms.setMatrixAt(
      i,
      matrix.makeRotationZ(q[5]).setPosition(q[2], q[3], q[4]),
    ),
  );
  for (const [i, q] of seats.entries()) {
    matrix
      .makeRotationZ(q[5])
      .setPosition(q[2], q[3], q[4])
      .toArray(transforms, i * 16);
  }
  const detailCenter = new T.Vector3(Infinity, Infinity, Infinity);
  let previousRadius = 0;
  function updateDetail(at: T.Vector3, radius: number) {
    if (radius === previousRadius && at.distanceToSquared(detailCenter) < 1.4)
      return;
    detailCenter.copy(at);
    previousRadius = radius;
    for (const { full, distant } of groups) full.count = distant.count = 0;
    for (let i = 0; i < seats.length; i++) {
      const q = seats[i];
      const dx = q[2] - at.x,
        dy = q[3] - at.y;
      const { full, distant } = groups[accents[i]];
      const batch =
        dx * dx + dy * dy < radius * radius &&
        full.count < full.instanceMatrix.count
          ? full
          : distant;
      const offset = batch.count++ * 16;
      const dest = batch.instanceMatrix.array;
      for (let k = 0; k < 16; k++) dest[offset + k] = transforms[i * 16 + k];
    }
    for (const { full, distant } of groups)
      full.instanceMatrix.needsUpdate =
        distant.instanceMatrix.needsUpdate = true;
  }
  const centeredYaw = Math.atan2(-eye.x, -eye.y),
    centeredTilt = -Math.atan2(eye.z, Math.hypot(eye.x, eye.y));
  let yaw = centeredYaw,
    tilt = centeredTilt,
    pointer = false,
    ox = 0,
    oy = 0;
  let raf = 0,
    tick = 0,
    seconds = 0,
    last = 0,
    paused = false,
    reported = -1;
  let path: Walk | undefined;
  let report: (state: WalkProgress | null) => void;
  let extras:
    | {
        portal: T.Mesh;
        cut: T.BufferGeometry;
        seat: T.InstancedMesh<T.BufferGeometry>;
      }
    | undefined;
  const projected = new T.Vector3();
  function draw() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    if (path && extras) {
      const frame = path.at(seconds);
      camera.position.copy(frame.position);
      const entry =
        fixture >= 5 ? 1 - T.MathUtils.smoothstep(seconds, 0.3, 2.6) : 0;
      camera.fov = T.MathUtils.lerp(
        w < h ? 87 : 70 + 9 * entry,
        55,
        frame.settle,
      );
      camera.lookAt(
        frame.position.x + Math.cos(frame.heading),
        frame.position.y + Math.sin(frame.heading),
        frame.position.z + Math.tan(frame.pitch + 0.16 * entry),
      );
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      extras.seat.visible = frame.settle < 0.3;
      if (marker) {
        projected.copy(path.target);
        projected.z += 1.03;
        projected.project(camera);
        const inView =
          seconds > path.gateTime - 1 &&
          seconds < path.chairTime - 0.22 &&
          Math.abs(projected.x) < 0.8 &&
          Math.abs(projected.y) < 0.72 &&
          Math.abs(projected.z) < 1;
        marker.style.display = inView ? "block" : "none";
        if (inView) {
          marker.style.left = (projected.x + 1) * 50 + "%";
          marker.style.top = (1 - projected.y) * 50 + "%";
        }
      }
      if (Math.abs(seconds - reported) > 0.075) {
        reported = seconds;
        report({
          seconds,
          duration: path.duration,
          phase: frame.phase,
          paused,
        });
      }
    } else {
      camera.position.copy(eye);
      camera.fov = canvas.closest(".compareScene")
        ? T.MathUtils.clamp(82 / camera.aspect, 55, 82)
        : 55;
      camera.updateProjectionMatrix();
      camera.lookAt(
        eye.x + Math.sin(yaw),
        eye.y + Math.cos(yaw),
        eye.z + Math.tan(tilt),
      );
    }
    updateDetail(camera.position, path && !context ? 7.5 : 13);
    render(scene, camera, !!path && !paused);
  }
  function size() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const factor = path && !context ? Math.min(1, 670 / w, 710 / h) : 1;
    renderer.setSize(Math.round(w * factor), Math.round(h * factor), false);
    draw();
  }
  function clearWalk() {
    cancelAnimationFrame(tick);
    tick = 0;
    path = undefined;
    previousRadius = 0;
    if (marker) marker.style.display = "none";
    if (!extras) return;
    stands.geometry = bowl;
    scene.remove(extras.portal, extras.seat);
    extras.portal.geometry.dispose();
    extras.cut.dispose();
    extras.seat.geometry.dispose();
    extras.seat.dispose();
    extras = undefined;
  }
  function finish() {
    if (!path) return;
    clearWalk();
    yaw = centeredYaw;
    tilt = centeredTilt;
    size();
    report(null);
  }
  function animate(now: number) {
    if (!path || paused || abort.aborted) return;
    seconds += Math.max(0, Math.min((now - last) / 1000, 0.25));
    last = now;
    if (seconds >= path.duration) {
      finish();
      return;
    }
    draw();
    tick = requestAnimationFrame(animate);
  }
  function start(block: number, notify: (state: WalkProgress | null) => void) {
    if (path || abort.aborted) return;
    pointer = false;
    const route = createWalk(block, seat);
    const portal = new T.Mesh(entrance(route, theme), shade);
    const cut = openGate(bowl, route);
    const selected =
      route.accessible === "Wheelchair space" ? bayModel() : chair.clone();
    const color = selected.attributes.color;
    for (let i = 0; i < color.count; i++) color.setXYZ(i, 0.11, 0.98, 1);
    extras = { portal, cut, seat: add(selected, 1) };
    extras.seat.setMatrixAt(
      0,
      matrix.makeRotationZ(seat[5]).setPosition(seat[2], seat[3], seat[4]),
    );
    stands.geometry = cut;
    scene.add(portal);
    path = route;
    report = notify;
    seconds = 0;
    paused = false;
    reported = -1;
    size();
    last = performance.now();
    tick = requestAnimationFrame(animate);
  }
  function toggle() {
    if (!path) return;
    paused = !paused;
    cancelAnimationFrame(tick);
    reported = -1;
    draw();
    if (!paused) {
      last = performance.now();
      tick = requestAnimationFrame(animate);
    }
  }
  function seek(time: number) {
    if (!path) return;
    seconds = T.MathUtils.clamp(time, 0, path.duration);
    last = performance.now();
    reported = -1;
    draw();
  }
  const resize = new ResizeObserver(size);
  resize.observe(canvas);
  const schedule = () => {
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        draw();
      });
  };
  canvas.onpointerdown = (e) => {
    if (path) return;
    pointer = true;
    ox = e.clientX;
    oy = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!pointer) return;
    yaw -= (e.clientX - ox) * 0.004;
    tilt = T.MathUtils.clamp(tilt + (e.clientY - oy) * 0.003, -1.25, 1.15);
    ox = e.clientX;
    oy = e.clientY;
    schedule();
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    pointer = false;
  };
  canvas.onkeydown = (e) => {
    if (path) return;
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      yaw += e.key === "ArrowLeft" ? -0.15 : e.key === "ArrowRight" ? 0.15 : 0;
      tilt = T.MathUtils.clamp(
        tilt + (e.key === "ArrowDown" ? -0.1 : e.key === "ArrowUp" ? 0.1 : 0),
        -1.2,
        1.1,
      );
      draw();
    }
  };
  size();
  abort.addEventListener("abort", () => {
    cancelAnimationFrame(raf);
    clearWalk();
    canvas.onpointerdown =
      canvas.onpointermove =
      canvas.onpointerup =
      canvas.onpointercancel =
      canvas.onkeydown =
        null;
    resize.disconnect();
    [bowl, proxy, roof].forEach((g) => g.dispose());
    for (const { full, distant } of groups) {
      full.geometry.dispose();
      distant.geometry.dispose();
    }
    platforms.geometry.dispose();
    shade.dispose();
    scene.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
    });
    renderer.dispose();
  });
  return { start, toggle, seek, finish };
}
