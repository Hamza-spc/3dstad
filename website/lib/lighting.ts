import * as T from "three";
import { key, lightMode, graphicsKey } from "./day";
import { graphicsTier } from "./render-budget";
import { grainMap, loadGrain, skyProbe } from "./surfaces";

export function lightScene(
  scene: T.Scene,
  material: T.ShaderMaterial,
  signal: AbortSignal,
  draw: () => void,
  design: number,
  context: WebGL2RenderingContext | null,
) {
  const night = scene.background;
  const u = material.uniforms;
  u.daylight = { value: false };
  u.sunset = { value: 0 };
  u.quality = { value: graphicsTier(context) };
  u.inWalk = { value: false };
  u.gateForward = { value: new T.Vector3() };
  u.gateOrigin = { value: new T.Vector3() };
  u.grit = { value: context ? grainMap() : null };
  u.skyLight = { value: null };
  function update() {
    const mode = lightMode(design);
    scene.userData.day = u.daylight.value = mode !== "night";
    scene.userData.sunset = u.sunset.value = Number(mode === "sunset");
    scene.background =
      mode === "day"
        ? new T.Color(0xc4e0f7)
        : mode === "sunset"
          ? new T.Color(0xf6ac76)
          : night;
    if (context) {
      u.skyLight.value?.dispose();
      u.skyLight.value = skyProbe(mode);
    }
  }
  update();
  // Low uses the small local grain map, avoiding a second full stadium
  // draw at startup. Upgrade once if the user chooses a higher profile.
  let requested = false;
  function refine() {
    if (
      requested ||
      u.quality.value < 2 ||
      !context?.getExtension("WEBGL_compressed_texture_etc")
    )
      return;
    requested = true;
    loadGrain(signal).then(
      (map) => {
        if (signal.aborted) return map.dispose();
        u.grit.value.dispose();
        u.grit.value = map;
        draw();
      },
      () => {
        /* Keep the generated grain map when offline. */
      },
    );
  }
  refine();
  window.addEventListener(
    key,
    () => {
      update();
      draw();
    },
    { signal },
  );
  window.addEventListener(
    graphicsKey,
    () => {
      u.quality.value = graphicsTier(context);
      refine();
    },
    { signal },
  );
  signal.addEventListener(
    "abort",
    () => {
      u.grit.value?.dispose();
      u.skyLight.value?.dispose();
    },
    { once: true },
  );
}
