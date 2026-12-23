import { mediaUrl } from "./media";
import * as T from "three";
import { venueBanks, venueFor } from "./designs";
import type { software } from "./software";

// The two original logos are baked into one strip by qa/prepare-boards.mjs.
async function artwork() {
  const image = new Image();
  image.src = mediaUrl("/boards/ribbon.webp");
  await image.decode();
  const strip = document.createElement("canvas");
  strip.width = image.naturalWidth;
  strip.height = image.naturalHeight;
  strip.getContext("2d")!.drawImage(image, 0, 0);
  return strip;
}
let source: Promise<HTMLCanvasElement | undefined> | undefined;
export function loadBoards() {
  return (source ??= artwork().catch(() => {
    source = undefined;
    return undefined;
  }));
}

function venueRibbon(sponsors: HTMLCanvasElement, design: number) {
  const venue = venueFor(design);
  if (!venue) return sponsors;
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
  g.fillText(design === 8 ? "GRAND STADE DE TANGER" : venue.name.toUpperCase(), 1024, 122, 1910);
  g.fillStyle = "#095137";
  g.fillRect(2048, 0, 512, 160);
  g.fillStyle = "#ffffff";
  g.font = "bold 83px Arial, sans-serif";
  g.fillText(design === 8 ? "TANGER" : venue.city.toUpperCase(), 2304, 112, 462);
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
    const height = pitch ? 0.94 : 1.14;
    const bottom = pitch ? 0.055 : ring[0].z - height - 0.035;
    const points = ring.map(({ corners: [a, , c] }) => {
      const pt = new T.Vector2(...a);
      return pt.addScaledVector(
        pt
          .clone()
          .sub(new T.Vector2(...c))
          .normalize(),
        pitch ? 1.055 : 0.13,
      );
    });
    const lengths = points.map((v, i) =>
      v.distanceTo(points[(i + 1) % points.length]),
    );
    const circumference = lengths.reduce((a, b) => a + b, 0);
    const repeats = Math.max(1, Math.round(circumference / (height * 25.6)));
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
  strip = venueRibbon(strip, design);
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
        // Cabinet joints stay still as the artwork moves behind them.
        vec2 dp=fwidth(panel);
        float joint=abs(fract(panel.x*22.+.5)-.5);
        float bezel=smoothstep(.004,.011,joint);
        float edge=min(panel.y,1.-panel.y);
        float trim=smoothstep(.014,.036,edge);
        float visible=1.-smoothstep(.003,.018,dp.y);
        float dots=.5+.25*cos(402.12*panel.y)+.25*cos(402.12*panel.x*25.6);
        c=mix(vec3(.045,.061,.087),c*.88+.018,trim);
        c*=mix(1.,(.67+.33*bezel)*(.73+.36*dots),visible);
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
    const period = 13600;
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
