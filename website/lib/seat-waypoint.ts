import * as T from "three";
import { waypointSize, type Walk } from "./walk";

// Bake the luminous rim once, so the walk doesn't need a full-screen bloom pass.
function arrowArt() {
  const art = document.createElement("canvas");
  art.width = art.height = 256;
  const g = art.getContext("2d")!;
  const outline = new Path2D();
  outline.moveTo(128, 196);
  outline.lineTo(60, 120);
  outline.lineTo(103, 120);
  outline.lineTo(103, 60);
  outline.lineTo(153, 60);
  outline.lineTo(153, 120);
  outline.lineTo(196, 120);
  outline.closePath();

  const glass = g.createLinearGradient(60, 0, 196, 0);
  glass.addColorStop(0, "#20ecdc");
  glass.addColorStop(0.49, "#78fff5");
  glass.addColorStop(0.5, "#05dfcd");
  glass.addColorStop(1, "#008eb0");
  g.fillStyle = glass;
  g.shadowColor = "#00ffe5";
  g.shadowBlur = 28;
  g.fill(outline);
  g.lineJoin = "round";
  g.strokeStyle = "#00ebd7";
  g.lineWidth = 9;
  g.shadowBlur = 14;
  g.stroke(outline);
  g.shadowBlur = 0;
  g.strokeStyle = "#dcffff";
  g.lineWidth = 4;
  g.stroke(outline);
  return art;
}

export function seatWaypoint(
  route: Pick<Walk, "target" | "gateTime" | "chairTime" | "accessible" | "resumeTime">,
  canvas: HTMLCanvasElement,
  webgl: boolean,
) {
  const art = arrowArt();
  const texture = new T.CanvasTexture(art);
  texture.colorSpace = T.SRGBColorSpace;
  // Fold the wings back, keeping the central ridge directly over the seat.
  const shape = new T.PlaneGeometry(2, 2, 2, 1);
  for (const i of [0, 2, 3, 5]) shape.attributes.position.setZ(i, -0.13);
  const material = new T.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const arrow = new T.Mesh(shape, material);
  arrow.name = "Seat waypoint";
  arrow.rotation.order = "ZXY";
  arrow.rotation.x = Math.PI / 2;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const ctx = webgl ? null : canvas.getContext("2d");
  const projected = new T.Vector3();

  function update(camera: T.PerspectiveCamera, time: number) {
    const { target, gateTime, chairTime } = route;
    const fadeIn = T.MathUtils.smoothstep(time, gateTime - 1.45, gateTime - 0.45);
    const fadeOut = T.MathUtils.smoothstep(time, chairTime - 1.04, chairTime);
    arrow.visible = fadeIn > 0 && fadeOut < 1;
    if (!arrow.visible) return;

    const dx = camera.position.x - target.x;
    const dy = camera.position.y - target.y;
    const distance = Math.hypot(dx, dy);
    // Keep the tip over the seat and limit its apparent size on the final step.
    const { height, tip } = waypointSize(
      distance,
      route.accessible === "Wheelchair space",
    );
    material.depthTest = time < gateTime || time > route.resumeTime;
    const wave = motion.matches ? 0 : Math.sin(time * 2.7);
    const lift = (0.15 + 0.1 * wave) * Math.min(1, distance / 2);
    arrow.position.copy(target);
    arrow.position.z += tip + lift + height / 2;
    arrow.rotation.z = Math.atan2(dx, -dy);
    arrow.scale.setScalar(height * 128 / 136);
    material.opacity = fadeIn * (1 - fadeOut) * (0.83 + 0.09 * wave);
  }

  // The CPU renderer draws its LED layer last. Composite the same artwork
  // afterwards using the walk camera's projection and drawing-buffer size.
  function paintFallback(camera: T.PerspectiveCamera) {
    if (!ctx || !arrow.visible) return;
    projected.copy(arrow.position).applyMatrix4(camera.matrixWorldInverse);
    const depth = -projected.z;
    if (depth < camera.near || depth > camera.far) return;
    const { width, height } = canvas;
    const size =
      (height * camera.projectionMatrix.elements[5] * arrow.scale.x) / depth;
    projected.applyMatrix4(camera.projectionMatrix);
    ctx.save();
    ctx.globalAlpha = material.opacity;
    ctx.drawImage(
      art,
      ((1 + projected.x) * width - size) / 2,
      ((1 - projected.y) * height - size) / 2,
      size,
      size,
    );
    ctx.restore();
  }

  function dispose() {
    shape.dispose();
    material.dispose();
    texture.dispose();
  }
  return { arrow, update, paintFallback, dispose };
}
