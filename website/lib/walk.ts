import { Vector3, MathUtils } from "three";
import { accessType, bankFor } from "./designs";
import { code, section, tier, type Seat } from "./model";

const { clamp, lerp, smoothstep } = MathUtils;
const quarter = Math.PI / 2;
const bearing = (v: Vector3) => Math.atan2(v.y, v.x);
function turn(a: number, b: number, t: number) {
  return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
}
// Constant walking pace with short, continuous acceleration and braking.
function travel(t: number, ramp = 0.15) {
  const u = clamp(t, 0, 1);
  if (u < ramp) return (u * u) / (2 * ramp * (1 - ramp));
  if (u > 1 - ramp) return 1 - (1 - u) ** 2 / (2 * ramp * (1 - ramp));
  return (u - ramp / 2) / (1 - ramp);
}

// Keep the gate sign in frame, then look down the aisle.
function tunnelPitch(t: number) {
  return lerp(0.02, -0.18, smoothstep(t, 0.6, 2.5));
}

export function seatEye(q: Seat) {
  return new Vector3(q[2], q[3], q[4] + 1.19);
}

// Share the marker's resting height with the camera. Tracking its animated
// bob instead would move the whole stadium during the close-up.
export function waypointSize(distance: number, bay: boolean) {
  const height =
    clamp(distance * 0.19, 0.19, 0.76) + Math.max(0, distance - 11) * 0.044;
  return { height, tip: bay ? 0.22 : 0.99 };
}

export function createWalk(block: number, seat: Seat, focus = true) {
  const route = walkingPath(block, seat);
  const { gateTime, target } = route;
  const pause = focus ? 3.4 : 0;

  // Both routes brake to rest at the tunnel exit. Freeze the walking clock
  // here, while the marker, camera turn and lens continue in real time.
  function at(seconds: number) {
    const elapsed = seconds - gateTime;
    const frame = route.at(elapsed <= 0 ? seconds : Math.max(gateTime, seconds - pause));
    const edge = Math.min(elapsed, pause - elapsed);
    if (edge <= 0) return { ...frame, zoom: 1 };

    const dx = target.x - frame.position.x;
    const dy = target.y - frame.position.y;
    const distance = Math.hypot(dx, dy);
    const { tip, height } = waypointSize(
      distance,
      route.accessible === "Wheelchair space",
    );
    const dz = target.z + tip + 0.12 - frame.position.z;
    const pan = smoothstep(edge, 0, 1.05);
    frame.heading = turn(frame.heading, Math.atan2(dy, dx), pan);
    frame.pitch = lerp(frame.pitch, Math.atan2(dz, distance), pan);
    // Pan first, then tighten the lens. Leave space for the chair below
    // the arrow and limit magnification for seats right beside the gate.
    const framing = Math.max(1.65, height * 2.45);
    const magnification = clamp(Math.hypot(distance, dz) / framing, 1.35, 6);
    const zoom = magnification ** smoothstep(edge, 0.48, 1.28);
    return { ...frame, zoom };
  }
  return {
    ...route,
    at,
    resumeTime: gateTime + pause,
    rowTime: route.rowTime + pause,
    chairTime: route.chairTime + pause,
    duration: route.duration + pause,
  };
}

function walkingPath(block: number, seat: Seat) {
  const [row, number, x, y, z, yaw] = seat;
  const bank = bankFor(block);
  if (block >= 5000 && !bank)
    throw Error("Load the seat inventory before walking.");
  const accessible = accessType(block, code(seat));
  const level = tier(block),
    rows = bank?.counts.length ?? [18, 4, 16][level],
    rise = bank?.rise ?? [0.39, 0.45, 0.51][level];
  // Dimensions follow the stepped rings in scripts/build.py, in metres.
  const step = bank
      ? Math.hypot(
          bank.corners[2][0] - bank.corners[0][0],
          bank.corners[2][1] - bank.corners[0][1],
        ) / rows
      : 0.82,
    tread = 0.33;
  const backZ = z + (rows - row) * rise;
  const length = (rows - row) * step + 0.85;
  const up = new Vector3(0, 0, 1);
  const outward = new Vector3(-Math.sin(yaw), Math.cos(yaw), 0);
  const target = new Vector3(x, y, z),
    eye = seatEye(seat);
  const front = target.clone().addScaledVector(outward, -tread);
  let out: Vector3, right: Vector3, corner: Vector3 | undefined;
  let aisle: Vector3,
    span: number,
    arc = 0;
  let acrossRow: Vector3 | undefined;
  if (bank) {
    // The aisle follows the first edge of this trapezoidal seating bank.
    const [a, , c] = bank.corners;
    out = new Vector3(c[0] - a[0], c[1] - a[1], 0).normalize();
    right = up.clone().cross(out);
    acrossRow = up.clone().cross(outward);
    aisle = new Vector3(a[0], a[1], z)
      .addScaledVector(out, (row - 0.5) * step)
      .addScaledVector(outward, -tread);
    span = front.clone().sub(aisle).dot(acrossRow);
  } else if (block < 800) {
    out = outward;
    right = up.clone().cross(out);
    const end = Math.abs(out.x) > 0.5;
    const width = end ? 17 : 18;
    const seatX = front.dot(right);
    let edge = Math.round(seatX / width) * width;
    // The pitch access tunnels take the place of two aisles for the first six rows.
    if (
      level === 0 &&
      row <= 6 &&
      !end &&
      Math.abs(edge - (out.y > 0 ? -36 : 0)) < 0.01
    ) {
      edge += Math.sign(seatX - edge) * width;
    }
    span = seatX - edge - Math.sign(seatX - edge) * 0.38;
    aisle = front.clone().addScaledVector(right, -span);
  } else {
    // Follow the arc, including the unsplit front rows of the lower corners.
    corner = new Vector3(Math.sign(x) * 54, Math.sign(y) * 34, z);
    const radius = front.distanceTo(corner);
    const slice = quarter / (level === 2 ? 3 : level === 0 && row <= 6 ? 1 : 2);
    const polar = bearing(outward);
    const edge = Math.round(polar / slice) * slice;
    const side = Math.sign(polar - edge);
    const entry = edge + side * Math.asin(0.37 / radius);
    arc = polar - entry;
    span = radius * arc;
    out = new Vector3(Math.cos(edge), Math.sin(edge), 0);
    right = up.clone().cross(out);
    aisle = corner
      .clone()
      .addScaledVector(
        new Vector3(Math.cos(entry), Math.sin(entry), 0),
        radius,
      );
  }
  const direction = Math.sign(span);
  const gate = aisle.clone().addScaledVector(out, length);
  gate.z = backZ;
  const gateName =
    bank?.gate ??
    ["W", "SW", "S", "SE", "E", "NE", "N", "NW"][section(block)] + "-" + block;
  // Approach from behind the last row on a level gallery. The entrance,
  // landing and destination share a floor height and avoid the stepped aisle.
  if (accessible) {
    const side = up.clone().cross(outward);
    const threshold = gate.clone().addScaledVector(out, 1.25);
    const depth = threshold.clone().sub(target).dot(outward);
    const turnPoint = target.clone().addScaledVector(outward, depth);
    const lateral = turnPoint.clone().sub(threshold).dot(side);
    const gateTime = 6;
    const rowTime = gateTime + 0.6 + Math.abs(lateral) / 1.45;
    const chairTime = rowTime + 0.6 + depth / 1.2;
    const duration = chairTime + 1.1;
    const inward = bearing(out) + Math.PI;
    const along = bearing(side) + (lateral < 0 ? Math.PI : 0);
    const finalYaw = Math.atan2(-eye.y, -eye.x);
    const finalPitch = -Math.atan2(eye.z, Math.hypot(x, y));
    function at(seconds: number) {
      const t = clamp(seconds, 0, duration);
      const position = threshold.clone();
      if (t < gateTime)
        position.addScaledVector(out, 12.8 * (1 - travel(t / gateTime)));
      else if (t < rowTime)
        position.lerp(turnPoint, travel((t - gateTime) / (rowTime - gateTime)));
      else
        position
          .copy(turnPoint)
          .lerp(target, travel((t - rowTime) / (chairTime - rowTime)));
      const settle = smoothstep(t, chairTime - 0.35, duration);
      position.z += lerp(
        accessible === "Wheelchair space" ? 1.19 : 1.59,
        1.19,
        settle,
      );
      const heading = turn(
        turn(inward, along, smoothstep(t, gateTime - 0.7, gateTime + 0.65)),
        finalYaw,
        smoothstep(t, rowTime - 1.03, rowTime + 0.58),
      );
      const pitch = lerp(
        lerp(
          tunnelPitch(t),
          -0.65,
          smoothstep(t, gateTime - 1.45, gateTime + 0.32),
        ),
        finalPitch,
        settle,
      );
      const phase =
        t < gateTime - 0.6
          ? "Gate " + gateName
          : t < rowTime
            ? "Level access"
            : "Seat " + number;
      return { position, heading, pitch, phase, settle };
    }
    return {
      block,
      gateName,
      gate: threshold,
      out,
      right,
      aisle: turnPoint,
      direction: Math.sign(lateral),
      span: lateral,
      level,
      eye,
      target,
      gateTime,
      rowTime,
      chairTime,
      duration,
      at,
      accessible,
    };
  }
  const gateTime = 5.1;
  const rowTime = gateTime + 0.65 + length / 2.75;
  const chairTime = rowTime + 1.12 + Math.abs(span) / 2.12;
  const duration = chairTime + 1.85;
  const inward = bearing(out) + Math.PI;
  const finalYaw = Math.atan2(-eye.y, -eye.x);
  const finalPitch = -Math.atan2(eye.z, Math.hypot(x, y));
  function at(seconds: number) {
    const t = clamp(seconds, 0, duration);
    const down = travel((t - gateTime) / (rowTime - gateTime), 0.2);
    const across = travel((t - rowTime) / (chairTime - rowTime), 0.19);
    const enter = clamp(t / gateTime, 0, 1);
    const settle = smoothstep(t, chairTime + 0.18, duration);
    const steps = length * down;
    const walk = gate.clone();
    if (t < gateTime) {
      // Ease to a stop at the threshold.
      walk.addScaledVector(
        out,
        12.8 * (1 - enter) ** 1.65 * (1 + 1.65 * enter),
      );
    } else if (t < rowTime) {
      walk.addScaledVector(out, -steps);
      walk.z = backZ - clamp((steps - 0.55) / step, 0, rows - row) * rise;
    } else if (corner) {
      walk
        .copy(aisle)
        .sub(corner)
        .applyAxisAngle(up, arc * across)
        .add(corner);
    } else walk.copy(aisle).addScaledVector(acrossRow ?? right, span * across);
    const stride = 1.52 + 6.6 * t;
    // Ease off the step rhythm at the tunnel stop, turn and arrival.
    const moving =
      smoothstep(Math.abs(t - gateTime), 0, .62) *
      smoothstep(Math.abs(t - rowTime), 0, .33) *
      smoothstep(t, 0, 0.6) *
      (1 - smoothstep(t, chairTime - 0.45, chairTime));
    const bob = .021 * Math.sin(stride) * moving;
    walk.z += 1.59 + bob;
    walk.addScaledVector(right, .016 * Math.sin(stride / 2) * moving);
    walk.lerp(eye, settle);

    const lookDown = smoothstep(t, gateTime - 1.6, gateTime + 0.15);
    const lookAcross = smoothstep(t, rowTime - 0.71, rowTime + 0.63);
    const approach = smoothstep(t, chairTime - 1.55, chairTime - 0.02);
    const along =
      bearing(acrossRow ?? right) +
      (direction < 0 ? Math.PI : 0) +
      arc * across -
      direction * lerp(0.17, 0.68, approach);
    const heading = turn(
      turn(inward, along, lookAcross),
      finalYaw,
      smoothstep(t, chairTime - 0.08, duration - 0.18),
    );
    const aim = lerp(tunnelPitch(t), -0.62, lookDown);
    const inspect = lerp(
      -0.34,
      -1.1,
      smoothstep(t, chairTime - 1.45, chairTime + 0.22),
    );
    const pitch = lerp(lerp(aim, inspect, lookAcross), finalPitch, settle);
    const phase =
      t < gateTime - 1.3
        ? "Gate " + gateName
        : t < rowTime - 0.65
          ? "Section " + block
          : t < chairTime - 0.65
            ? "Turn " + (direction > 0 ? "right" : "left") + " · Row " + row
            : "Seat " + number;
    return { position: walk, heading, pitch, phase, settle };
  }
  return {
    block,
    gateName,
    gate,
    accessible,
    out,
    right,
    aisle,
    direction,
    span,
    level,
    eye,
    target,
    gateTime,
    rowTime,
    chairTime,
    duration,
    at,
  };
}
export type Walk = ReturnType<typeof createWalk>;
