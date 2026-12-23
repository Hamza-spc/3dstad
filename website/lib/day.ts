export const key = "wc2030.lighting";
export const modes = ["day", "sunset", "night"] as const;
export type LightMode = (typeof modes)[number];
export function lightMode(design?: number): LightMode {
  const value = localStorage.getItem(key);
  return (
    modes.find((mode) => mode === value) ?? (design === 8 ? "day" : "night")
  );
}
export const isDay = (design?: number) => lightMode(design) !== "night";
export function changeLight(day: boolean | LightMode) {
  localStorage.setItem(
    key,
    typeof day === "boolean" ? (day ? "day" : "night") : day,
  );
  window.dispatchEvent(new Event(key));
}

export const graphicsKey = "wc2030.quality";
export const qualityNames = ["auto", "low", "medium", "high", "ultra"] as const;
export type Quality = (typeof qualityNames)[number];
export function qualitySetting() {
  return (
    qualityNames.find((q) => q === localStorage.getItem(graphicsKey)) ?? "auto"
  );
}
export const atmosphere = () =>
  (localStorage.getItem("wc2030.atmosphere") ??
    String(
      matchMedia("(min-width: 900px) and (pointer: fine)").matches &&
        qualitySetting() !== "low",
    )) === "true";
export const audioKey = "wc2030.sound";
export const soundOn = () => sessionStorage.getItem(audioKey) === "true";
export function setGraphics(
  option: "quality" | "atmosphere" | "sound",
  value: string,
) {
  const storage = option === "sound" ? sessionStorage : localStorage;
  storage.setItem("wc2030." + option, value);
  window.dispatchEvent(new Event(graphicsKey));
}
