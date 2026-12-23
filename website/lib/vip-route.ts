import { MathUtils, Vector3 } from "three";
import { seatEye } from "./walk";
import { vipStep, type VipChair } from "./vip";

export const passageX = -5.28;
export const doorY = -7.7;
export const gateY = -15.2;
const startY = -19.3;
const { lerp, smoothstep, smootherstep } = MathUtils;
export type Shot = {
  position: Vector3;
  yaw: number;
  tilt: number;
  fov: number;
};
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const turn = (a: number, b: number, t: number) =>
  a + wrapAngle(b - a) * t;

export function vipEye(c: VipChair) {
  return new Vector3(c.x, c.y + 0.035, c.z + 1.19);
}

// The stadium uses a +Y outward normal. The room's +Y faces the pitch.
export function roomRotation(c: VipChair) {
  return c.q[5] + Math.PI;
}
export function vipView(c: VipChair, aspect: number): Shot {
  const eye = seatEye(c.q);
  return {
    position: vipEye(c),
    yaw: wrapAngle(Math.atan2(-eye.x, -eye.y) + roomRotation(c)),
    tilt: -Math.atan2(eye.z, Math.hypot(eye.x, eye.y)),
    fov: lerp(78, 62, smoothstep(aspect, 0.6, 1.5)),
  };
}
export function boxView(aspect: number): Shot {
  const portrait = 1 - smoothstep(aspect, 0.78, 1.52);
  const span = Math.max(14.82 - 5.1 * portrait, 8.02 * aspect);
  return {
    position: new Vector3(0, 13.6, 2.1 + 0.99 * portrait),
    yaw: Math.PI,
    tilt: -0.037 - 0.062 * portrait,
    fov: MathUtils.radToDeg(2 * Math.atan(span / (2 * aspect * 12.48))),
  };
}

// A crane move over the balcony. Turn above the armrests and only then
// descend into the chair so the lens never flies through the seat backs.
export function settle(
  c: VipChair,
  aspect: number,
  t: number,
  look?: Shot,
): Shot {
  const from = boxView(aspect),
    to = look ?? vipView(c, aspect);
  const slide = smootherstep(t, 0, 0.86);
  const pos = from.position.clone().lerp(to.position, slide);
  pos.x = lerp(0, c.x, smootherstep(t, 0, 0.76));
  pos.z =
    lerp(from.position.z, 2.79, smoothstep(t, 0, 0.55)) +
    0.37 * Math.sin(slide * Math.PI);
  pos.z = lerp(pos.z, to.position.z, smootherstep(t, 0.6, 1));
  const angle = Math.atan2(c.x, c.y - from.position.y);
  // Sweep through the open middle of the suite, away from the nearest wall.
  const lead = turn(from.yaw, angle, smoothstep(t, 0, 0.41));
  const destination =
    Math.abs(wrapAngle(to.yaw)) < 0.9
      ? wrapAngle(to.yaw) + (c.x > 0 ? 2 * Math.PI : 0)
      : Math.PI + wrapAngle(to.yaw - Math.PI);
  const yaw = lerp(lead, destination, smootherstep(t, 0.36, 0.91));
  const tilt = lerp(
    lerp(from.tilt, -0.24, smoothstep(t, 0, 0.49)),
    to.tilt,
    smoothstep(t, 0.56, 1),
  );
  return {
    position: pos,
    yaw,
    tilt,
    fov: lerp(from.fov, to.fov, smootherstep(t, 0.08, 0.9)),
  };
}

// A private, metre-scale passage, then the unobstructed aisle beside the
// room. The accessible row stays at the same elevation as the gate.
export function vipRoute(c: VipChair | undefined) {
  const aisle = c && c.z > 0 ? -1.292 : 1.47;
  const stop = -3.51;
  const front = !c || c.z === 0;
  const gateTime = 8.75;
  const resumeTime = gateTime + (c ? 2.38 : 1.55);
  const turnTime = resumeTime + (aisle - stop) * 0.54 + 0.42;
  const acrossDuration = c
    ? Math.max(1.25, (c.x - passageX) * 0.51 + 0.41)
    : 2.8;
  const chairTime = turnTime + acrossDuration + 0.56;
  const duration = chairTime + (c ? 1.31 : 2.05);
  const target = new Vector3(
    c?.x ?? 0,
    c?.y ?? 0,
    (c?.z ?? 0) + (c?.bay ? 0 : 0.43),
  );
  const focus = Math.atan2(target.x - passageX, target.y - stop);
  // Hold a few paces in front of the gate until the owner passes verification.
  const checkTime = 1.13;
  function at(seconds: number, aspect: number): Shot {
    const s = MathUtils.clamp(seconds, 0, duration);
    const wide = lerp(85, 69, smoothstep(aspect, 0.7, 1.55));
    const walking =
      1 -
      smoothstep(s, gateTime - 0.6, gateTime) +
      smoothstep(s, resumeTime, resumeTime + 0.4) *
        (1 - smoothstep(s, chairTime - 0.64, chairTime));
    const down = smoothstep(s, resumeTime, turnTime);
    const across = smoothstep(
      s,
      turnTime - 0.28,
      turnTime + 0.03 + acrossDuration,
    );
    const arrive = smootherstep(s, chairTime - 0.52, duration);
    // Short acceleration and deceleration, with a nearly constant pace through both openings.
    const u = Math.min(1, s / gateTime),
      ramp = 0.11;
    const travel =
      (u < ramp
        ? (u * u) / (2 * ramp)
        : u > 1 - ramp
          ? 1 - ramp - (1 - u) ** 2 / (2 * ramp)
          : u - ramp / 2) /
      (1 - ramp);
    const y = lerp(lerp(startY, stop, travel), aisle, down);
    const z =
      1.63 + vipStep - (front ? vipStep * smoothstep(y, -1.21, 0.28) : 0);
    const bob = c?.z ? 0 : 0.018 * walking;
    const pos = new Vector3(
      passageX + bob * Math.sin(s * 5.9),
      y,
      z + bob * Math.sin(s * 11.8),
    );
    pos.x = lerp(pos.x, c?.x ?? 0, across);
    const zoom =
      smoothstep(s, gateTime - 0.18, gateTime + 0.67) *
      (1 - smoothstep(s, resumeTime - 0.77, resumeTime + 0.02));
    const pan =
      smoothstep(s, gateTime - 1.36, gateTime + 0.27) *
      (1 - smoothstep(s, resumeTime - 0.6, resumeTime + 0.9));
    let yaw = focus * pan;
    let tilt =
      lerp(0.132, -0.034, smoothstep(s, 0.93, 2.39)) +
      0.08 * smoothstep(s, 3.2, 4.4) * (1 - smoothstep(s, 4.4, 5.5));
    const angle = c
      ? Math.atan2(
          c.z + (c.bay ? 0.35 : 1.41) - z,
          Math.hypot(c.x - passageX, c.y - stop),
        )
      : -0.145;
    tilt = lerp(tilt, angle, pan);
    const aim = smoothstep(s, turnTime - 0.87, turnTime + 0.41);
    yaw = turn(yaw, Math.PI / 2, aim);
    tilt = lerp(tilt, -0.19, aim);
    let fov = lerp(
      wide,
      c
        ? MathUtils.clamp(
            155 / (2 + Math.hypot(c.x - passageX, c.y - stop)),
            29,
            wide,
          )
        : wide,
      zoom,
    );
    if (c) {
      const end = vipView(c, aspect);
      pos.lerp(end.position, arrive);
      yaw = turn(
        yaw,
        end.yaw,
        smootherstep(s, turnTime + acrossDuration - 0.74, duration - 0.24),
      );
      tilt = lerp(tilt, end.tilt, arrive);
      fov = lerp(fov, end.fov, arrive);
    } else {
      const end = boxView(aspect);
      const pull = smootherstep(s, turnTime + acrossDuration - 0.46, duration);
      pos.lerp(end.position, pull);
      pos.z += 0.64 * Math.sin(Math.PI * pull);
      yaw = turn(
        yaw,
        end.yaw,
        smootherstep(s, turnTime + 0.26, duration - 0.87),
      );
      tilt = lerp(tilt, end.tilt, pull);
      fov = lerp(fov, end.fov, pull);
    }
    return { position: pos, yaw, tilt, fov };
  }
  return {
    target,
    gateTime,
    resumeTime,
    chairTime,
    checkTime,
    duration,
    at,
    accessible: c?.bay ? ("Wheelchair space" as const) : undefined,
  };
}
