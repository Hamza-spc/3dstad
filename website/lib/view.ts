import type { loungeCamera, VipControls, VipInput } from "./lounge-camera";
import { boxForSeat, type VipBox } from "./vip";
import { matchday } from "./atmosphere";
import { stadiumSound } from "./sound";
import { focusPass } from "./focus";
import { graphicsKey } from "./day";
import { chairDetails, matchEquipment } from "./terraces";
import { stadiumSky } from "./tangier";
import { surfaces } from "./surfaces";
import { lightScene } from "./lighting";
import { createWalk, seatEye, type Walk } from "./walk";
import { seatWaypoint } from "./seat-waypoint";
import { entrance, openGate } from "./entrance";
import { software } from "./software";
import { displayBoards, loadBoards } from "./boards";
import { ChairBatch, chairTransform } from "./chair-batch";
import { limitedGraphics, renderBudget } from "./render-budget";
import * as T from "three";
import { code, type Blocks, type Seat } from "./model";

import themes, { accessType, bankFor } from "./designs";
import { bayModel, chairModel, venueBowl } from "./venues";
import { geometry, seatFinish, seatPalette, recolor, interior, venueRoof } from "./venues";
let pending: Promise<[T.BufferGeometry, T.BufferGeometry]> | undefined;
export function preload() {
  if (!pending) pending = Promise.all([geometry("bowl", 280), chairModel()]);
  pending.catch(() => {
    pending = undefined;
  });
  return pending;
}
export type ViewControls = {
  start: (block: number, onWalking: (walking: boolean) => void) => void;
  finish: () => void;
  admit: () => void;
  vip?: VipControls;
};
export async function viewer(
  canvas: HTMLCanvasElement,
  seat: Seat,
  blocks: Blocks,
  abort: AbortSignal,
  fixture = 0,
  booked?: {
    block: number;
    created: number;
    match?: string;
    atGate?: () => void;
    arrived: (suite?: VipBox) => void;
    inspect?: VipInput["inspect"];
    seated?: VipInput["seated"];
  },
  vip?: VipInput,
): Promise<ViewControls | undefined> {
  // A VIP chair selected on the ordinary map, in comparison or from a
  // purchased ticket must resolve to the same room as the lounge picker.
  if (!vip && fixture >= 5) {
    const block =
      booked?.block ??
      Object.keys(blocks)
        .map(Number)
        .find((b) => {
          const bank = bankFor(b);
          return (
            bank?.zone === 3 &&
            seat[0] >= bank.counts.length - 2 &&
            blocks[b].includes(seat)
          );
        });
    const match = block && boxForSeat(block, code(seat), blocks, booked?.created);
    if (match) vip = {
      box: match.box,
      initial: match.chair.slot,
      fixture: booked?.match,
      inspect: booked?.inspect,
      seated: booked?.seated,
    };
  }
  const [[base, chair], roof, strip, lounge] = await Promise.all([
    fixture >= 5 ? Promise.all([venueBowl(fixture), chairModel(fixture)]) : preload(),
    venueRoof(fixture),
    fixture >= 5 ? loadBoards() : undefined,
    vip ? import("./lounge-camera") : undefined,
  ]);
  if (abort.aborted) return;
  const theme = themes[fixture],
    bowl = fixture >= 5 ? base : interior(base, theme);
  const limited = limitedGraphics();
  const context = canvas.getContext("webgl2", {
    preserveDrawingBuffer: !!strip,
    antialias: !limited,
    alpha: false,
  });
  const renderer = context
    ? new T.WebGLRenderer({
        canvas,
        context,
        antialias: !limited,
        alpha: false,
      })
    : software(canvas);
  const render = displayBoards(renderer, fixture, strip, abort);

  const single = !canvas.closest(".compareScene");
  const sound = single ? stadiumSound(abort) : undefined;
  let focus: ReturnType<typeof focusPass> | undefined;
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
 ${chairTransform}
 varying vec3 tint,loc,n,chairPoint;
 varying float chairHeight;
 void main(){
 chairPoint=position;
 chairHeight=-1.;
 vec4 p=vec4(position,1.);
 n=normal;
 #ifdef USE_INSTANCING
 chairHeight=position.z;
 mat4 seatTransform=chairMatrix();
 p=seatTransform*p;
 n=mat3(seatTransform)*normal;
 #endif
 tint=color;loc=p.xyz;
 gl_Position=projectionMatrix*modelViewMatrix*p;
 }`,
    fragmentShader: `
 uniform bool daylight;
 varying vec3 tint,loc,n,chairPoint;
 varying float chairHeight;
 ${surfaces}
 void main(){
   gl_FragColor=vec4(surface(loc,n,tint,chairHeight),1.);
 }`,
  });
  lightScene(scene, shade, abort, draw, fixture, context);
  if (context) stadiumSky(scene, abort);
  const stands = new T.Mesh(bowl, shade);
  const canopy = new T.Mesh(roof, shade);
  scene.add(stands, canopy);
  let room: ReturnType<typeof loungeCamera> | undefined;
  let bay = false;
  const seats: Seat[] = [];
  const accents: number[] = [];
  const bays: Seat[] = [];
  for (const [block, list] of Object.entries(blocks)) {
    for (const q of list) {
      if (Math.hypot(q[2] - seat[2], q[3] - seat[3]) < 0.1) {
        bay = accessType(+block, code(q)) === "Wheelchair space";
        continue;
      }
      if (accessType(Number(block), code(q)) === "Wheelchair space") {
        bays.push(q);
        continue;
      }
      seats.push(q);
      accents.push(seatFinish(fixture, Number(block), q));
    }
  }
  const proxy =
    seats.length > 35000
      ? new T.PlaneGeometry(fixture === 8 ? 0.5 : 0.455, fixture === 8 ? 0.79 : 0.62)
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
  // Only near chairs need full matrices. Far chairs use compact positions and yaw.
  const groups = seatPalette(fixture).map((color, k) => {
    const count = accents.filter((v) => v === k).length;
    const distant = new ChairBatch(recolor(proxy, { 0x295cb8: color }), shade, count, !!context);
    scene.add(distant.mesh);
    return {
      // A 13 m detail radius covers a small fraction of even the largest bowl.
      full: add(recolor(chair, { 0x2454aa: color }), Math.min(count, 3000)),
      distant, farCount: 0,
    };
  });
  const matrix = new T.Matrix4();
  const platforms = add(bayModel(), bays.length);
  bays.forEach((q, i) =>
    platforms.setMatrixAt(
      i,
      matrix.makeRotationZ(q[5]).setPosition(q[2], q[3], q[4]),
    ),
  );
  const details = context ? chairDetails(scene, abort) : null;
  const equipment = context
    ? matchEquipment(scene, roof, abort, fixture)
    : null;
  const detailCenter = new T.Vector3(Infinity, Infinity, Infinity);
  let previousRadius = 0;
  function updateDetail(at: T.Vector3, radius: number) {
    if (radius === previousRadius && at.distanceToSquared(detailCenter) < 1.4)
      return;
    detailCenter.copy(at);
    details?.reset();
    previousRadius = radius;
    for (const group of groups) group.full.count = group.farCount = 0;
    for (let i = 0; i < seats.length; i++) {
      const q = seats[i];
      const dx = q[2] - at.x,
        dy = q[3] - at.y;
      const group = groups[accents[i]];
      const { full, distant } = group;
      // The gate close-up can magnify the destination from beyond the
      // camera's detail radius. Keep a small patch of real chairs there.
      const distance = dx * dx + dy * dy;
      const seatDistance = path && context ? (q[2]-eye.x)**2 + (q[3]-eye.y)**2 : Infinity;
      if ((distance < radius * radius || seatDistance < 36) && full.count < full.instanceMatrix.count) {
        details?.place(q, Math.min(distance, seatDistance));
        full.setMatrixAt(full.count++, matrix.makeRotationZ(q[5]).setPosition(q[2], q[3], q[4]));
      } else distant.place(group.farCount++, q);
    }
    if (path && path.accessible !== "Wheelchair space") details?.place(seat, 0);
    details?.commit();
    for (const { full, distant, farCount } of groups) {
      full.instanceMatrix.needsUpdate = true;
      distant.commit(farCount);
    }
  }
  // Widen the Tangier sightline and leave headroom for the open skyline.
  const seatFov = fixture === 8 ? 64 : 55;
  const headroom = fixture === 8 ? .112 : 0;
  const centeredYaw = Math.atan2(-eye.x, -eye.y),
    centeredTilt = headroom - Math.atan2(eye.z, Math.hypot(eye.x, eye.y));
  let yaw = centeredYaw,
    tilt = centeredTilt,
    pointer = false,
    ox = 0,
    oy = 0;
  let raf = 0,
    tick = 0,
    seconds = 0,
    last = 0;
  let path: Walk | undefined;
  let locked = !!booked?.atGate;
  let waiting = false;
  function admit() {
    if (!waiting || abort.aborted) return;
    waiting = locked = false;
    last = performance.now();
    tick = requestAnimationFrame(animate);
  }
  let onWalking: ((walking: boolean) => void) | undefined;
  let extras:
    | {
        portal: T.Mesh;
        cut: T.BufferGeometry;
        roofCut: T.BufferGeometry;
        seat: T.InstancedMesh<T.BufferGeometry>;
        waypoint: ReturnType<typeof seatWaypoint>;
      }
    | undefined;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const cinematic = !!context && single && !booked && !vip && fixture >= 5;
  const gpu = context?.getExtension("WEBGL_debug_renderer_info");
  const emulated =
    !!gpu &&
    /swiftshader|llvmpipe|software/i.test(
      context?.getParameter(gpu.UNMASKED_RENDERER_WEBGL),
    );
  let approach = cinematic && !reduced.matches && !emulated;
  const arrival = performance.now();
  const highlight = approach
    ? add(bay ? bayModel() : chair.clone(), 1)
    : undefined;
  if (highlight) {
    const color = highlight.geometry.attributes.color;
    for (let i = 0; i < color.count; i++) color.setXYZ(i, 1, 0.75, 0.13);
    highlight.setMatrixAt(
      0,
      matrix.makeRotationZ(seat[5]).setPosition(seat[2], seat[3], seat[4]),
    );
    abort.addEventListener("abort", () => highlight.geometry.dispose(), {
      once: true,
    });
  }
  function draw() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (room) return room.draw(w, h);
    camera.aspect = w / h;
    if (highlight) highlight.visible = false;
    if (reduced.matches) approach = false;
    if (approach && !reduced.matches) {
      const t = T.MathUtils.clamp((performance.now() - arrival) / 1900, 0, 1);
      const d = 1 - T.MathUtils.smootherstep(t, 0, 0.95);
      const spin = 1 - T.MathUtils.smootherstep(t, 0.31, 1);
      const a = yaw + Math.PI * spin;
      camera.position
        .copy(eye)
        .add(
          new T.Vector3(
            4.3 * Math.sin(yaw) * d,
            4.3 * Math.cos(yaw) * d,
            3.4 * d,
          ),
        );
      camera.zoom = 1;
      camera.fov = seatFov + 12 * d;
      camera.lookAt(
        camera.position.x + Math.sin(a),
        camera.position.y + Math.cos(a),
        camera.position.z + Math.tan(T.MathUtils.lerp(tilt, -0.765, spin)),
      );
      camera.updateProjectionMatrix();
      if (highlight) highlight.visible = d > 0.12;
      approach = t < 1;
      if (approach) schedule();
    } else if (path && extras) {
      const frame = path.at(seconds);
      camera.position.copy(frame.position);
      // Lead in across the forecourt before reaching the reader.
      if (seconds < 0) camera.position.addScaledVector(path.out, 5 * T.MathUtils.smootherstep(-seconds,0,2.15));
      const entry =
        fixture >= 5 ? 1 - T.MathUtils.smoothstep(seconds, 0.3, 2.6) : 0;
      camera.zoom = frame.zoom;
      camera.fov = T.MathUtils.lerp(
        w < h ? 87 : 70 + 9 * entry,
        seatFov,
        frame.settle,
      );
      camera.lookAt(
        frame.position.x + Math.cos(frame.heading),
        frame.position.y + Math.sin(frame.heading),
        frame.position.z + Math.tan(frame.pitch + headroom * frame.settle),
      );
      camera.updateProjectionMatrix();
      extras.seat.visible = frame.settle < 0.3;
      extras.waypoint.update(camera, seconds);
    } else {
      camera.position.copy(eye);
      camera.zoom = 1;
      camera.fov = canvas.closest(".compareScene")
        ? T.MathUtils.clamp(82 / camera.aspect, seatFov, 82)
        : seatFov;
      camera.updateProjectionMatrix();
      camera.lookAt(
        eye.x + Math.sin(yaw),
        eye.y + Math.cos(yaw),
        eye.z + Math.tan(tilt),
      );
    }
    const tier = shade.uniforms.quality.value;
    equipment?.(tier);
    const radius =
      (fixture === 8 && path ? 7.5 : 12) * [1, 0.57, 0.75, 1, 1.28][tier];
    updateDetail(camera.position, path && !context ? 7.5 : radius);
    const lens =
      camera.zoom > 1 && tier >= 3 && renderer instanceof T.WebGLRenderer
        ? (focus ??= focusPass(renderer, abort))
        : undefined;
    lens?.begin();
    render(scene, camera, !!path || approach);
    lens?.end(camera, eye);
    sound?.update(camera, !!path && seconds < path.gateTime);
    // The moving LEDs render in a separate pass. Draw the marker last so
    // a banner behind it cannot overwrite the translucent arrow.
    if (extras?.waypoint.arrow.visible) {
      if (renderer instanceof T.WebGLRenderer) {
        renderer.autoClear = false;
        renderer.render(extras.waypoint.arrow, camera);
        renderer.autoClear = true;
      } else extras.waypoint.paintFallback(camera);
    }
  }
  function size() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    // Cap moving frames on dense terraces and restore full detail on arrival.
    const factor = emulated
      ? Math.min(1, 900 / w, 860 / h)
      : path && !context
        ? Math.min(1, 670 / w, 710 / h)
        : path && fixture === 8
          ? Math.min(1, 1152 / w, 1050 / h)
          : 1;
    renderer.setPixelRatio(
      renderBudget(
        w,
        h,
        devicePixelRatio,
        1.55,
        limited,
        !!path,
        shade.uniforms.quality.value,
      ),
    );
    renderer.setSize(Math.round(w * factor), Math.round(h * factor), false);
    draw();
  }
  function clearWalk() {
    cancelAnimationFrame(tick);
    tick = 0;
    shade.uniforms.inWalk.value = false;
    path = undefined;
    previousRadius = 0;
    onWalking?.(false);
    onWalking = undefined;
    if (!extras) return;
    stands.geometry = bowl;
    canopy.geometry = roof;
    scene.remove(extras.portal, extras.seat);
    extras.waypoint.dispose();
    extras.portal.geometry.dispose();
    extras.cut.dispose();
    extras.roofCut.dispose();
    extras.seat.geometry.dispose();
    extras.seat.dispose();
    extras = undefined;
  }
  function finish() {
    if (!path || locked) return;
    clearWalk();
    yaw = centeredYaw;
    tilt = centeredTilt;
    size();
  }
  function animate(now: number) {
    if (!path || abort.aborted) return;
    seconds += Math.max(0, Math.min((now - last) / 1000, 0.25));
    last = now;
    // Stop outside the scanners (9.37 m from the tunnel exit), including level routes.
    if (locked && path.at(seconds).position.sub(path.gate).dot(path.out) <= 11.95) {
      // Clamp the last approach step so slow frames still leave the sign in view.
      while (seconds > 0 && path.at(seconds).position.sub(path.gate).dot(path.out) < 11.95)
        seconds = Math.max(0, seconds - 0.01);
      waiting = true;
      draw();
      booked?.atGate?.();
      return;
    }
    if (seconds >= path.duration) {
      finish();
      return;
    }
    draw();
    tick = requestAnimationFrame(animate);
  }
  function start(block: number, notify: (walking: boolean) => void) {
    if (path || abort.aborted) return;
    approach = pointer = false;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const route = createWalk(block, seat, !reducedMotion);
    const portal = new T.Mesh(entrance(route, theme), shade);
    const cut = openGate(bowl, route);
    const selected =
      route.accessible === "Wheelchair space" ? bayModel() : chair.clone();
    const color = selected.attributes.color;
    for (let i = 0; i < color.count; i++) color.setXYZ(i, 0.11, 0.98, 1);
    // Some roof supports intersect the approach, including the upper Fès gates.
    const roofCut = openGate(roof, route);
    const waypoint = seatWaypoint(route, canvas, !!context);
    extras = { portal, cut, roofCut, seat: add(selected, 1), waypoint };
    extras.seat.setMatrixAt(
      0,
      matrix.makeRotationZ(seat[5]).setPosition(seat[2], seat[3], seat[4]),
    );
    stands.geometry = cut;
    canopy.geometry = roofCut;
    scene.add(portal);
    shade.uniforms.inWalk.value = true;
    shade.uniforms.gateOrigin.value.copy(route.gate);
    shade.uniforms.gateForward.value.copy(route.out);
    path = route;
    sound?.announce(route.gateName);
    onWalking = notify;
    seconds = locked && !reducedMotion ? -2.15 : 0;
    notify(true);
    size();
    last = performance.now();
    tick = requestAnimationFrame(animate);
  }

  const resize = new ResizeObserver(size);
  resize.observe(canvas);
  window.addEventListener(graphicsKey, size, { signal: abort });
  const schedule = () => {
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        draw();
      });
  };
  if (single && context && fixture >= 5 && !vip)
    matchday(
      scene,
      fixture,
      seats,
      seat,
      abort,
      () => (emulated ? 1 : shade.uniforms.quality.value),
      schedule,
      () => emulated || !!path || approach,
    );
  canvas.onpointerdown = (e) => {
    if (path) return;
    approach = false;
    pointer = true;
    schedule();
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
      approach = false;
      yaw += e.key === "ArrowLeft" ? -0.15 : e.key === "ArrowRight" ? 0.15 : 0;
      tilt = T.MathUtils.clamp(
        tilt + (e.key === "ArrowDown" ? -0.1 : e.key === "ArrowUp" ? 0.1 : 0),
        -1.2,
        1.1,
      );
      draw();
    }
  };
  if (vip && lounge) {
    room = lounge.loungeCamera(
      vip,
      renderer,
      canvas,
      abort,
      schedule,
      (cam) => {
        equipment?.(shade.uniforms.quality.value);
        updateDetail(cam.position, 9);
        render(scene, cam, true);
        sound?.update(cam, true);
      },
      booked,
    );
    size();
  } else if (booked)
    start(booked.block, (moving) => {
      if (!moving && !abort.aborted) booked.arrived();
    });
  else size();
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
      scene.remove(distant.mesh);
      distant.dispose();
    }
    platforms.geometry.dispose();
    shade.dispose();
    scene.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
    });
    renderer.dispose();
  });
  if (room)
    return {
      start: room.start,
      finish: room.finish,
      admit: room.admit,
      vip: room.controls,
    };
  return { start, finish, admit };
}
