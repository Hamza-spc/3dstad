export const key = "wc2030.lighting";
export const isDay = (design?: number) =>
  (localStorage.getItem(key) ?? (design === 8 ? "day" : "night")) === "day";
export function changeLight(day: boolean) {
  localStorage.setItem(key, day ? "day" : "night");
  window.dispatchEvent(new Event(key));
}
