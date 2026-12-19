// The Spring release fingerprints public assets. Keep plain paths for local
// tests and the standalone site, where there is no generated manifest.
declare const __STADIUM_MEDIA__: Record<string, string>;
const versions: Record<string, string> =
  typeof __STADIUM_MEDIA__ === "undefined" ? {} : __STADIUM_MEDIA__;

export function mediaUrl(path: string) {
  return versions[path] ? path + "?v=" + versions[path] : path;
}
