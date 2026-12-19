// Size the drawing buffer independently of CSS. Seat picking and camera poses
// continue to use CSS pixels even on high-density phones and in comparison mode.
export function renderBudget(
  width: number,
  height: number,
  dpr: number,
  maxDpr: number,
  limited: boolean,
  moving = false,
) {
  const target = limited
    ? moving
      ? 450000
      : 900000
    : moving
      ? 1450000
      : 3300000;
  return Math.min(
    dpr || 1,
    maxDpr,
    limited ? 1.25 : 2,
    Math.sqrt(target / Math.max(1, width * height)),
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
