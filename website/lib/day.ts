export const key = "wc2030.lighting";
export const isDay = () => localStorage.getItem(key) === "day";
export function changeLight(day: boolean) {
  localStorage.setItem(key, day ? "day" : "night");
  window.dispatchEvent(new Event(key));
}
