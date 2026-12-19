import * as T from "three";

import { key, isDay } from "./day";

// Update the active renderer in place, keeping the camera and selected seats.
export function lightScene(
  scene: T.Scene,
  material: T.ShaderMaterial,
  signal: AbortSignal,
  draw: () => void,
  design?: number,
) {
  const night = scene.background;
  const sky = document.createElement("canvas");
  sky.width = 2;
  sky.height = 256;
  const ctx = sky.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, "#549fe6");
  gradient.addColorStop(0.55, "#d7efff");
  gradient.addColorStop(1, "#f1e8cb");
  // The Tangier aerial ground plane fades to this colour at its outer edge.
  ctx.fillStyle = design === 8 ? "#c4e0f7" : gradient;
  ctx.fillRect(0, 0, 2, 256);
  const texture = new T.CanvasTexture(sky);
  texture.colorSpace = T.SRGBColorSpace;
  const daylight = (material.uniforms.daylight = { value: false });
  function update() {
    const day = isDay(design);
    scene.userData.day = day;
    scene.background = day ? texture : night;
    daylight.value = day;
  }
  update();
  window.addEventListener(
    key,
    () => {
      update();
      draw();
    },
    { signal },
  );
  signal.addEventListener("abort", () => texture.dispose(), { once: true });
}
