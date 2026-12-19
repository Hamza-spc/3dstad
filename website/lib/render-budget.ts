import { qualitySetting } from "./day";
// Size the drawing buffer independently of CSS. Seat picking and camera poses
// continue to use CSS pixels even on high-density phones and in comparison mode.
export function renderBudget(
  width: number,
  height: number,
  dpr: number,
  maxDpr: number,
  limited: boolean,
  moving = false,
  tier = 3,
) {
  const target = limited
    ? moving
      ? 450000
      : 900000
    : moving
      ? 1450000
      : 3300000;
  const scale = [1, 0.66, 0.8, 1, 1.4][tier];
  return Math.min(
    dpr || 1,
    maxDpr,
    limited ? 1.25 : 2,
    Math.sqrt((target * scale) / Math.max(1, width * height)),
  );
}

export function limitedGraphics() {
  const { deviceMemory, hardwareConcurrency } = navigator as Navigator & {
    deviceMemory?: number;
  };
  return (
    (deviceMemory ?? 8) <= 4 ||
    (hardwareConcurrency > 0 && hardwareConcurrency <= 4)
  );
}

// Profile 1 keeps the CPU fallback and small devices on a conservative budget.
export function graphicsTier(gl: WebGL2RenderingContext | null) {
  if (!gl) return 1;
  const requested = qualitySetting();
  if (requested !== "auto")
    return { low: 1, medium: 2, high: 3, ultra: 4 }[requested];
  if (limitedGraphics() || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 8192)
    return 1;
  return matchMedia("(pointer: coarse)").matches ||
    gl.getParameter(gl.MAX_SAMPLES) < 4
    ? 2
    : 3;
}
