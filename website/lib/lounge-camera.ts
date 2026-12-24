import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { suiteWalk, type Amenity, type SuiteControls } from "./suite-walk";
import { hospitality } from "./hospitality";
import { seatWaypoint } from "./seat-waypoint";
import { seatEye } from "./walk";
import {
  boxView,
  roomRotation,
  settle,
  vipEye,
  vipRoute,
  vipView,
  type Shot,
} from "./vip-route";
import type { VipBox, VipChair } from "./vip";
import type { software } from "./software";

export type VipPhase =
  | "exploring"
  | "entering"
  | "picking"
  | "seating"
  | "seated"
  | "walking";
export type SeatTarget = {
  slot: number;
  left: number;
  top: number;
  width: number;
  height: number;
};
export type VipInput = {
  box: VipBox;
  fixture?: string;
  inspect?: (id: Amenity | number) => void;
  seated?: (atSeat: boolean) => void;
  initial?: number;
  phase?: (phase: VipPhase) => void;
  targets?: (list: SeatTarget[]) => void;
};
export type VipControls = {
  suite?: SuiteControls;
  switchBox: (next: VipBox) => void;
  choose: (slot: number) => void;
  overview: () => void;
  navigate: (slot?: number) => void;
  style: (
    taken: ReadonlySet<number>,
    selected: ReadonlySet<number>,
    hover: number,
  ) => void;
};

function targets(camera: T.PerspectiveCamera, box: VipBox) {
  camera.updateMatrixWorld();
  return box.chairs.map((c) => {
    const lo = new T.Vector3(c.x + 0.718, c.y + 0.19, c.z + 0.04).project(
      camera,
    );
    const hi = new T.Vector3(c.x - 0.718, c.y + 0.19, c.z + 1.45).project(
      camera,
    );
    // Percentage coordinates allow the browser's native buttons to remain
    // aligned to the projected 3D seats across DPR and adaptive quality changes.
    return {
      slot: c.slot,
      left: 50 * (1 + lo.x),
      top: 50 * (1 - hi.y),
      width: 50 * (hi.x - lo.x),
      height: 50 * (hi.y - lo.y),
    };
  });
}

export function loungeCamera(
  input: VipInput,
  renderer: T.WebGLRenderer | ReturnType<typeof software>,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  schedule: () => void,
  drawField: (cam: T.PerspectiveCamera) => void,
  booked?: { atGate?: () => void; arrived: (suite?: VipBox) => void },
) {
  let box = input.box;
  const room = hospitality(box, input.fixture);
  const camera = new T.PerspectiveCamera(55, 1, 0.034, 80);
  const field = new T.PerspectiveCamera(55, 1, 0.085, 460);
  const vertical = new T.Vector3(0, 0, 1);
  camera.up.copy(vertical);
  field.up.copy(vertical);
  const rotation = new T.Quaternion();
  const gl = renderer instanceof T.WebGLRenderer;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let active: VipChair | undefined =
    input.initial !== undefined ? box.chairs[input.initial] : undefined;
  let phase: VipPhase = active
    ? "seated"
    : box.suite !== undefined
      ? "exploring"
      : "entering";
  let pendingStep = false;
  // Standalone comparison canvases must not compete for keyboard input.
  const tour =
    input.phase || booked
      ? suiteWalk(
          box,
          canvas,
          camera,
          signal,
          schedule,
          () => phase === "exploring",
          (id) => {
            if (booked && typeof id === "number" && id !== active?.slot) return;
            input.inspect?.(id);
          },
          input.seated,
          input.phase ? leavePreview : undefined,
        )
      : undefined;
  if (box.suite !== undefined && gl) {
    const env = new RoomEnvironment(),
      generator = new T.PMREMGenerator(renderer);
    const map = generator.fromScene(env, 0.075);
    room.scene.environment = map.texture;
    generator.dispose();
    env.dispose();
    signal.addEventListener("abort", () => map.dispose(), { once: true });
  }
  let seconds = 0,
    previous = 0,
    pan = 0,
    tilt = 0,
    from: Shot | undefined,
    reverse = false;
  let route: ReturnType<typeof vipRoute> | undefined;
  let marker: ReturnType<typeof seatWaypoint> | undefined;
  let report: ((walking: boolean) => void) | undefined;
  let locked = !!booked?.atGate,
    waiting = false,
    reticle = 0,
    dragging = false,
    ox = 0,
    oy = 0;
  function show(next: VipPhase) {
    tour?.release();
    canvas.style.cursor = "";
    phase = next;
    seconds = previous = reticle = 0;
    dragging = false;
    input.phase?.(next);
    schedule();
  }
  function leavePreview(): boolean {
    if (!active || !tour || booked || signal.aborted) return false;
    // A short tap during the camera move should count, even if the key
    // is released before the first seated frame.
    if (phase === "seating" && !reverse) {
      pendingStep = true;
      return true;
    }
    if (phase !== "seated") return false;
    show("exploring");
    tour.atSeat(active, pan, tilt);
    tour.reset("Stand up");
    return true;
  }
  function overviewPhase() {
    return box.suite !== undefined ? "exploring" : "picking";
  }
  function finish() {
    if (!route || locked || signal.aborted) return;
    route = undefined;
    marker?.dispose();
    marker = undefined;
    pan = tilt = 0;
    if (booked && tour && active) {
      tour.atSeat(active);
      show("exploring");
    } else show(active ? "seated" : overviewPhase());
    report?.(false);
    report = undefined;
    booked?.arrived(tour ? box : undefined);
  }
  function navigate(slot?: number) {
    if (signal.aborted || route) return;
    active = slot === undefined ? undefined : box.chairs[slot];
    route = vipRoute(active);
    if (active) marker = seatWaypoint(route, canvas, gl);
    show("walking");
  }
  function admit() {
    if (!waiting || signal.aborted) return;
    locked = waiting = false;
    previous = 0;
    schedule();
  }
  function seated(c: VipChair) {
    const shot = vipView(c, camera.aspect);
    shot.yaw += pan;
    shot.tilt += tilt;
    return shot;
  }
  const controls: VipControls = {
    suite: tour
      ? {
          action(item) {
            if (route) return;
            if (item === "Stand up" && phase === "seated") {
              leavePreview();
              return;
            }
            if (active && (booked || item !== "Seats")) {
              // Keep the field aligned to the selected chair while walking.
              if (item === "My seat") {
                if (booked) tour.atSeat(active);
                else {
                  // Discard any unfinished exit before browsing seats again.
                  tour.reset("Explore");
                  pan = tilt = 0;
                  show("seated");
                }
              } else if (item !== "Seats") tour.reset(item);
              return;
            }
            active = undefined;
            if (item === "Seats") {
              show("picking");
              return;
            }
            tour.reset(item);
            show("exploring");
          },
          move: tour.move,
        }
      : undefined,
    switchBox(next) {
      if (phase !== "picking" || next.key === box.key || signal.aborted) return;
      box = next;
      room.switchBox(next);
      schedule();
    },
    choose(slot) {
      if (phase !== "picking" || !box.chairs[slot]) return;
      active = box.chairs[slot];
      pan = tilt = 0;
      reverse = false;
      from = undefined;
      show("seating");
    },
    overview() {
      if (phase !== "seated" || !active) return;
      from = seated(active);
      reverse = true;
      show("seating");
    },
    navigate,
    style(taken, selected, hover) {
      room.style(taken, selected, hover);
      schedule();
    },
  };
  function motion(aspect: number): Shot {
    if (route) {
      if (locked && (seconds >= route.checkTime || reduced.matches)) {
        seconds = route.checkTime;
        if (!waiting) {
          waiting = true;
          booked?.atGate?.();
        }
      }
      if (!locked && (seconds >= route.duration || reduced.matches)) {
        finish();
      } else {
        if (!waiting) schedule();
        return route.at(seconds, aspect);
      }
    }
    if (phase === "exploring" && tour) return tour.pose(aspect);
    if (phase === "entering") {
      const t = reduced.matches
        ? 1
        : T.MathUtils.smootherstep(seconds, 0, 1.47);
      if (t === 1) show("picking");
      else {
        const pose = boxView(aspect);
        pose.position.y += 6 * (1 - t);
        pose.position.z += 1.44 * (1 - t);
        pose.tilt -= 0.07 * (1 - t);
        schedule();
        return pose;
      }
    }
    if (phase === "seating" && active) {
      const t = reduced.matches
        ? 1
        : Math.min(1, seconds / (reverse ? 1.07 : 1.58));
      if (t === 1) {
        if (reverse) active = undefined;
        show(active ? "seated" : overviewPhase());
        if (pendingStep && tour) {
          pendingStep = false;
          leavePreview();
          return tour.pose(aspect);
        }
      } else {
        schedule();
        return settle(active, aspect, reverse ? 1 - t : t, from);
      }
    }
    return active ? seated(active) : boxView(aspect);
  }
  function draw(w: number, h: number) {
    if (signal.aborted || !w || !h) return;
    const now = performance.now();
    if (previous && !waiting)
      seconds += Math.min(0.18, (now - previous) / 1000);
    previous = now;
    camera.aspect = w / h;
    const pose = motion(camera.aspect);
    camera.position.copy(pose.position);
    camera.fov = pose.fov;
    camera.lookAt(
      pose.position.x + Math.sin(pose.yaw),
      pose.position.y + Math.cos(pose.yaw),
      pose.position.z + Math.tan(pose.tilt),
    );
    camera.updateProjectionMatrix();
    if (phase === "picking" && reticle !== w / h) {
      reticle = w / h;
      input.targets?.(targets(camera, box));
    }
    if (box.suite !== undefined) {
      const pos = pose.position;
      const near =
        Math.abs(pos.x) > 4.12
          ? 1 - T.MathUtils.smoothstep(Math.abs(pos.y + 1.12), 0.74, 1.67)
          : 0;
      room.slide(near);
    }
    room.outside.visible = pose.position.y > 2.7;
    const viewOutside = !room.outside.visible && Math.cos(pose.yaw) > -0.94;
    if (viewOutside) {
      // Draw the real pitch and bowl with the selected inventory coordinates.
      // Shift the entire local room rig with the eye, never the stadium seats.
      const c = active ?? box.chairs[2];
      rotation.setFromAxisAngle(vertical, roomRotation(c));
      field.position
        .copy(pose.position)
        .sub(vipEye(c))
        .applyQuaternion(rotation)
        .add(seatEye(c.q));
      field.quaternion.copy(camera.quaternion).premultiply(rotation);
      // The hall is behind the ordinary bowl's perimeter. Clip the original
      // retaining wall at the balcony opening during the approach.
      field.near = Math.max(0.085, 2.49 - pose.position.y);
      field.fov = camera.fov;
      field.aspect = camera.aspect;
      field.updateProjectionMatrix();
      drawField(field);
    }
    if (gl) {
      renderer.autoClear = false;
      if (viewOutside) renderer.clearDepth();
      else {
        renderer.setClearColor(0x0d0e11, 1);
        renderer.clear();
      }
      renderer.render(room.scene, camera);
      renderer.autoClear = true;
    } else renderer.renderRoom(room.scene, camera, viewOutside);
    if (marker) {
      marker.update(camera, seconds);
      if (marker.arrow.visible && gl) {
        renderer.autoClear = false;
        renderer.render(marker.arrow, camera);
        renderer.autoClear = true;
      } else if (!gl) marker.paintFallback(camera);
    }
  }
  canvas.onpointerdown = (e) => {
    if (phase !== "seated") return;
    dragging = true;
    ox = e.clientX;
    oy = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  };
  function rotate(dx: number, dy: number) {
    pan += dx;
    tilt = T.MathUtils.clamp(tilt + dy, -1, 1.19);
    schedule();
  }
  canvas.onpointermove = (e) => {
    if (!dragging) return;
    rotate((ox - e.clientX) * 0.004, (e.clientY - oy) * 0.003);
    ox = e.clientX;
    oy = e.clientY;
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    dragging = false;
  };
  canvas.onkeydown = (e) => {
    if (phase !== "seated" || !e.key.startsWith("Arrow")) return;
    e.preventDefault();
    rotate(
      e.key === "ArrowLeft" ? -0.15 : e.key === "ArrowRight" ? 0.15 : 0,
      e.key === "ArrowDown" ? -0.1 : e.key === "ArrowUp" ? 0.1 : 0,
    );
  };
  signal.addEventListener(
    "abort",
    () => {
      marker?.dispose();
      room.dispose();
    },
    { once: true },
  );
  input.phase?.(phase);
  if (booked) navigate(active?.slot);
  return {
    draw,
    controls,
    admit,
    finish,
    start(_block: number, change: (walking: boolean) => void) {
      if (route || signal.aborted) return;
      report = change;
      report(true);
      navigate(active?.slot);
    },
  };
}
