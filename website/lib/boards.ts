import * as T from "three";
import { venueBanks } from "./designs";
import type { software } from "./software";

// Decode the supplied artwork once, even with two simultaneous seat views.
async function artwork() {
  const [bet, daniox] = await Promise.all(
    ["1xbet", "daniox"].map(async (name) => {
      const image = new Image();
      image.src = "/boards/" + name + ".png";
      await image.decode();
      return image;
    }),
  );
  const strip = document.createElement("canvas");
  strip.width = 2048;
  strip.height = 160;
  const g = strip.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.fillStyle = "#f1faff";
  g.fillRect(0, 0, 900, 160);
  g.drawImage(bet, 12, 124, 296, 71, 139, 5, 622, 150);
  const blue = g.createLinearGradient(900, 0, 2048, 0);
  blue.addColorStop(0, "#07237d");
  blue.addColorStop(0.5, "#031344");
  blue.addColorStop(1, "#1036bc");
  g.fillStyle = blue;
  g.fillRect(900, 0, 1148, 160);
  // Place the icon beside the wordmark to fit a panoramic LED panel.
  g.drawImage(daniox, 674, 151, 419, 414, 1005, 10, 142, 140);
  g.drawImage(daniox, 446, 616, 902, 166, 1178, 9, 776, 142);
  g.fillStyle = "#44deff";
  for (const x of [0, 892]) g.fillRect(x, 0, 8, 160);
  g.fillStyle = "#081123";
  g.fillRect(0, 0, 2048, 4);
  g.fillRect(0, 156, 2048, 4);
  return strip;
}
let source: Promise<HTMLCanvasElement | undefined> | undefined;
export function loadBoards() {
  return (source ??= artwork().catch(() => {
    source = undefined;
    return undefined;
  }));
}

function tangierRibbon(sponsors: HTMLCanvasElement) {
  const strip = document.createElement("canvas");
  strip.width = 4096;
  strip.height = 160;
  const g = strip.getContext("2d")!;
  g.fillStyle = "#b6132b";
  g.fillRect(0, 0, 4096, 160);
  for (let i = 0; i < 7; i++) {
    g.fillStyle = i % 2 ? "#e42d3e" : "#cd1e31";
    g.beginPath();
    g.moveTo(i * 296, 0);
    g.lineTo(i * 296 + 230, 0);
    g.lineTo(i * 296 + 64, 160);
    g.fill();
  }
  g.fillStyle = "#ffffff";
  g.font = "bold 117px Arial, sans-serif";
  g.textAlign = "center";
  g.fillText("GRAND STADE DE TANGER", 1024, 122);
  g.fillStyle = "#095137";
  g.fillRect(2048, 0, 512, 160);
  g.fillStyle = "#ffffff";
  g.font = "bold 83px Arial, sans-serif";
  g.fillText("TANGER", 2304, 112);
  g.fillStyle = "#f5f6f7";
  g.fillRect(2560, 0, 1536, 160);
  g.drawImage(sponsors, 2560, 20, 1536, 120);
  return strip;
}

// Paired vertical vertices per edge. Each level has an integral number of
// repeats so that even the last corner scrolls without a seam.
export function boardGeometry(design: number) {
  const positions: number[] = [],
    coords: number[] = [],
    indices: number[] = [];
  const banks = venueBanks(design);
  for (const level of new Set(banks.map((b) => b.level))) {
    const ring = banks.filter((b) => b.level === level);
    const pitch = level === 0;
    const height = design === 8 ? (pitch ? 0.91 : 1.19) : (pitch ? 1.54 : 1.95);
    const bottom = pitch ? 0.025 : ring[0].z - height - 0.035;
    const points = ring.map(({ corners: [a, , c] }) => {
      const pt = new T.Vector2(...a);
      return pt.addScaledVector(
        pt
          .clone()
          .sub(new T.Vector2(...c))
          .normalize(),
        pitch ? 1.88 : 0.13,
      );
    });
    const lengths = points.map((v, i) =>
      v.distanceTo(points[(i + 1) % points.length]),
    );
    const circumference = lengths.reduce((a, b) => a + b, 0);
    const repeats = Math.max(1, Math.round(circumference / (height * (design === 8 ? 25.6 : 12.8))));
    let travelled = 0;
    for (let i = 0; i <= points.length; i++) {
      const { x, y } = points[i % points.length],
        j = positions.length / 3;
      const u = level * 0.37 - (travelled * repeats) / circumference;
      positions.push(x, y, bottom, x, y, bottom + height);
      coords.push(u, 0, u, 1);
      if (i < points.length) {
        indices.push(j + 2, j, j + 1, j + 2, j + 1, j + 3);
        travelled += lengths[i];
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(coords, 2));
  geo.setIndex(indices);
  return geo;
}

type Renderer = T.WebGLRenderer | ReturnType<typeof software>;

export function displayBoards(
  renderer: Renderer,
  design: number,
  strip: HTMLCanvasElement | undefined,
  signal: AbortSignal,
) {
  if (!strip || design < 5)
    return (scene: T.Scene, camera: T.PerspectiveCamera) =>
      renderer.render(scene, camera);
  if (design === 8) strip = tangierRibbon(strip);
  const geo = boardGeometry(design);
  const texture = new T.CanvasTexture(strip);
  texture.wrapS = T.RepeatWrapping;
  texture.anisotropy = 4;
  const phase = { value: 0 };
  const led = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { art: { value: texture }, phase },
    vertexShader: `
      varying vec2 panel;
      void main(){
        panel=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 panel;
      uniform sampler2D art;
      uniform float phase;
      void main(){
        vec2 p=vec2((gl_FrontFacing?panel.x:-panel.x)+phase,panel.y);
        vec3 c=texture2D(art,p).rgb;
        float scan=1.-smoothstep(.008,.03,fwidth(p.y));
        c*=1.-.085*scan*cos(201.062*p.y);
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const layer = new T.Scene();
  layer.add(new T.Mesh(geo, led));
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0,
    last = 0,
    idle = false;
  let camera: T.PerspectiveCamera;
  function paint(time: number) {
    last = time;
    const period = design === 8 ? 13600 : 6800;
    phase.value = motion.matches ? 0 : (time % period) / period;
    if (renderer instanceof T.WebGLRenderer) {
      // Keep the existing depth buffer, so chairs and people-facing rails
      // occlude the LEDs without resubmitting thousands of seat instances.
      renderer.autoClear = false;
      renderer.render(layer, camera);
      renderer.autoClear = true;
    } else renderer.scroll(phase.value);
  }
  function tick(time: number) {
    if (time - last >= 1000 / 30 - 1) paint(time);
    frame = requestAnimationFrame(tick);
  }
  function schedule() {
    cancelAnimationFrame(frame);
    if (idle && !motion.matches && !document.hidden)
      frame = requestAnimationFrame(tick);
  }
  document.addEventListener("visibilitychange", schedule, { signal });
  motion.addEventListener("change", schedule, { signal });
  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(frame);
      geo.dispose();
      led.dispose();
      texture.dispose();
    },
    { once: true },
  );
  return (
    scene: T.Scene,
    cam: T.PerspectiveCamera,
    moving = false,
    visible = true,
  ) => {
    camera = cam;
    idle = !moving && visible;
    if (renderer instanceof T.WebGLRenderer) renderer.render(scene, cam);
    else renderer.render(scene, cam, visible ? geo : undefined, strip);
    if (visible) paint(performance.now());
    schedule();
  };
}
