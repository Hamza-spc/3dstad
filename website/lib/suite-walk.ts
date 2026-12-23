import * as T from "three";
import type { Shot } from "./vip-route";
import type { VipBox } from "./vip";

export type Amenity =
  | "Menu"
  | "Buffet"
  | "Drinks"
  | "Match TV"
  | "Sofa"
  | "Balcony"
  | "Washroom";
export type SuiteAction = Amenity | "Explore" | "Stand up" | "Seats";
export type SuiteControls = {
  action: (item: SuiteAction) => void;
  move: (x: number, y: number) => void;
};
const { clamp, smoothstep } = T.MathUtils;
// Furniture bounds include the camera's clearance. Sliding panels open when
// approaching either staircase, without requiring a precise tap on a handle.
export function insideSuite(x: number, y: number) {
  if (Math.abs(x) > 5.94 || y < -7.07 || y > 2.12) return false;
  if (y > -1.45 && y < 1.19 && Math.abs(x) < 4.84) return false;
  const furniture = [
    [-4.13, -0.22, -3.97, -2.22],
    [-3.31, -0.84, -5.65, -3.99],
    [-4.47, 0.03, -7.4, -6.53],
    [-0.44, 4.08, -7.48, -5.57],
    [3.78, 5.58, -7.4, -5.79],
    [2.14, 5.1, -4.4, -2.29],
    [5.18, 6.01, -5.94, -4.81],
    [-6.1, -5.49, -2.79, -1.8],
  ];
  return !furniture.some(([l, r, b, f]) => x > l && x < r && y > b && y < f);
}
export function suiteWalk(
  box: VipBox,
  canvas: HTMLCanvasElement,
  camera: T.PerspectiveCamera,
  signal: AbortSignal,
  schedule: () => void,
  exploring: () => boolean,
  inspect: (id: Amenity | number) => void,
) {
  const position = new T.Vector3(0, -1.79, 2.53);
  let yaw = Math.PI,
    tilt = -0.123,
    dx = 0,
    dy = 0,
    previous = 0,
    down = false,
    ox = 0,
    oy = 0,
    moved = 0,
    sitting = false;
  const keys = new Set<string>();
  const targets: Array<
    [Amenity | number, number, number, number, number, number, number]
  > = [
    ["Match TV", -2.17, -7.19, 2.68, 3, 0.19, 1.72],
    ["Sofa", -2.18, -3.2, 1.51, 3.4, 1.23, 1.12],
    ["Drinks", 4.59, -6.29, 2.14, 1.26, 0.52, 2.32],
    ["Menu", 1.3, -5.94, 2.2, 0.53, 0.28, 0.62],
    ["Buffet", 1.97, -6.48, 1.99, 3.96, 1.15, 1.94],
    ["Washroom", 6.1, -3.38, 2.16, 0.31, 1.38, 2.38],
    ["Balcony", 0, -1.13, 2.45, 12.6, 0.06, 3.07],
    ...box.chairs.map(
      (c) =>
        [c.slot, c.x, c.y, 0.71, 1.57, 1.04, 1.44] as [
          number,
          number,
          number,
          number,
          number,
          number,
          number,
        ],
    ),
  ];
  const hitboxes = targets.map(([name, x, y, z, w, d, h]) => ({
    name,
    bounds: new T.Box3().setFromCenterAndSize(
      new T.Vector3(x, y, z),
      new T.Vector3(w, d, h),
    ),
  }));
  function hit(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - r.left) * 2) / r.width - 1,
        1 - ((e.clientY - r.top) * 2) / r.height,
      ),
      camera,
    );
    let closest = Infinity,
      result: Amenity | number | undefined;
    for (const { name, bounds } of hitboxes) {
      const point = ray.ray.intersectBox(bounds, new T.Vector3());
      if (!point) continue;
      const dist = point.distanceTo(camera.position);
      if (dist < closest) {
        result = name;
        closest = dist;
      }
    }
    return result;
  }
  function release() {
    keys.clear();
    dx = dy = 0;
    down = false;
  }
  window.addEventListener("blur", release, { signal });
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        !exploring() ||
        document.querySelector("dialog[open]") ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        ![
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
        ].includes(e.code)
      )
        return;
      e.preventDefault();
      keys.add(e.code);
      schedule();
    },
    { signal },
  );
  window.addEventListener("keyup", (e) => keys.delete(e.code), { signal });
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!exploring()) return;
      ox = e.clientX;
      oy = e.clientY;
      moved = 0;
      down = true;
      canvas.setPointerCapture(e.pointerId);
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!exploring()) return;
      if (!down) {
        canvas.style.cursor = hit(e) !== undefined ? "pointer" : "grab";
        return;
      }
      const sx = e.clientX - ox,
        sy = e.clientY - oy;
      moved += Math.abs(sx) + Math.abs(sy);
      yaw -= sx * 0.0047;
      tilt = clamp(tilt + sy * 0.0038, -1.14, 1.15);
      ox = e.clientX;
      oy = e.clientY;
      schedule();
    },
    { signal },
  );
  canvas.addEventListener(
    "pointerup",
    (e) => {
      if (!exploring() || !down) return;
      down = false;
      if (moved > 6) return;
      const name = hit(e);
      if (name !== undefined) inspect(name);
    },
    { signal },
  );
  canvas.addEventListener("pointercancel", release, { signal });
  function reset(item: SuiteAction) {
    release();
    sitting = item === "Sofa";
    tilt = -0.123;
    yaw = Math.PI;
    if (sitting) {
      position.set(-2.18, -3.27, 2.067);
      tilt = 0.141;
    } else if (item === "Balcony") {
      position.set(-5.2, 1.62, 1.59);
      yaw = 0.41;
      tilt = -0.25;
    } else if (item === "Stand up") position.set(-0.02, -3.51, 2.53);
    else position.set(0, -1.79, 2.53);
    previous = 0;
    schedule();
  }
  function pose(aspect: number): Shot {
    const now = performance.now(),
      dt = Math.min(0.08, (now - previous) / 1000);
    previous = now;
    const pressed = (k: string) => Number(keys.has(k));
    const side = dx + pressed("KeyD") - pressed("KeyA");
    const ahead =
      dy +
      pressed("KeyW") -
      pressed("KeyS") +
      pressed("ArrowUp") -
      pressed("ArrowDown");
    yaw += (pressed("ArrowRight") - pressed("ArrowLeft")) * dt * 1.62;
    if (!sitting && (side || ahead)) {
      const speed = (dt * 1.84) / Math.max(1, Math.hypot(side, ahead));
      const x =
        position.x + speed * (ahead * Math.sin(yaw) + side * Math.cos(yaw));
      const y =
        position.y + speed * (ahead * Math.cos(yaw) - side * Math.sin(yaw));
      if (insideSuite(x, position.y)) position.x = x;
      if (insideSuite(position.x, y)) position.y = y;
      position.z = 2.53 - 0.94 * smoothstep(position.y, -1.13, 0.27);
    }
    if (dx || dy || keys.size) schedule();
    return {
      position: position.clone(),
      yaw,
      tilt,
      fov: aspect < 0.88 ? 83 : 69,
    };
  }
  return {
    pose,
    reset,
    release,
    move: (x: number, y: number) => {
      dx = x;
      dy = y;
      schedule();
    },
  };
}
