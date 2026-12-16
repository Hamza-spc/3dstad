import { software } from "./software";
import * as T from "three";
import type { Blocks, Seat } from "./model";

// Decode compact triangle lists exported from Blender in stadium metres.
export async function geometry(name: string, scale: number) {
  const res = await fetch("/" + name + ".bin");
  if (!res.ok) throw Error("Geometry failed to load");
  const buf = await new Response(
    res.body!.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  const v = new DataView(buf),
    positions = new Float32Array(v.byteLength / 3),
    colors = new Float32Array(positions.length);
  for (let i = 0, j = 0; i < v.byteLength; i += 9) {
    for (let k = 0; k < 3; k++, j++) {
      positions[j] = v.getInt16(i + k * 2, true) / scale;
      colors[j] = v.getUint8(i + 6 + k) / 255;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}
let pending: Promise<[T.BufferGeometry, T.BufferGeometry]> | undefined;
export function preload() {
  if (!pending)
    pending = Promise.all([geometry("bowl", 280), geometry("chair", 10000)]);
  pending.catch(() => {
    pending = undefined;
  });
  return pending;
}
export async function viewer(
  canvas: HTMLCanvasElement,
  seat: Seat,
  blocks: Blocks,
  abort: AbortSignal,
) {
  const [bowl, chair] = await preload();
  if (abort.aborted) return;
  const context = canvas.getContext("webgl2", {
    antialias: true,
    alpha: false,
  });
  const renderer = context
    ? new T.WebGLRenderer({
        canvas,
        context,
        antialias: true,
        alpha: false,
      })
    : software(canvas);
  renderer.setPixelRatio(Math.min(1.55, devicePixelRatio));
  const scene = new T.Scene();
  scene.background = new T.Color(0x080d1b);
  const eye = new T.Vector3(seat[2], seat[3], seat[4] + 1.19);
  const camera = new T.PerspectiveCamera(55, 1, 0.08, 450);
  camera.up.set(0, 0, 1);
  camera.position.copy(eye);
  const shade = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
 varying vec3 tint,loc,n;
 void main(){
 vec4 p=vec4(position,1.);
 n=normal;
 #ifdef USE_INSTANCING
 p=instanceMatrix*p;
 n=mat3(instanceMatrix)*normal;
 #endif
 tint=color;loc=p.xyz;
 gl_Position=projectionMatrix*modelViewMatrix*p;
 }`,
    fragmentShader: `
 varying vec3 tint,loc,n;
 void main(){
 vec3 c=tint;
 float radius=length(loc.xy/vec2(65.,42.));
 float diffuse=.66+.32*abs(dot(normalize(n),normalize(vec3(-.35,.42,.95))));
 if(loc.z<.02 && c.g>c.r){c*=.89+.26*exp(-1.5*radius*radius);c+=.045*fract(sin(dot(floor(loc.xy*185.),vec2(18.31,12.44)))*441.54);}
 else if(c.r>.88 && c.g<.24)c*=vec3(.94,.83,1.);
 else if(c.r>.95 && c.b>.84)c=vec3(.99);
 else {
  float light=.84+.18*cos(loc.x*.11+loc.y*.04)+.12*cos(loc.y*.18);
  c*=diffuse*light;
  #ifdef USE_INSTANCING
   c*=.82+.22*abs(n.z)+.1*abs(n.x);
  #endif
  c+=.035*max(0.,n.z);
 }
 gl_FragColor=vec4(c,1.);
 }`,
  });
  scene.add(new T.Mesh(bowl, shade));
  const near: Seat[] = [],
    far: Seat[] = [];
  for (const q of Object.values(blocks).flat()) {
    if (Math.hypot(q[2] - seat[2], q[3] - seat[3]) < 0.1) continue;
    (Math.hypot(q[2] - seat[2], q[3] - seat[3]) < 13 ? near : far).push(q);
  }
  const proxy = new T.BoxGeometry(0.435, 0.24, 0.55).translate(0, 0.05, 0.62);
  const colors = new Float32Array(proxy.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([0.16, 0.36, 0.72], i);
  proxy.setAttribute("color", new T.BufferAttribute(colors, 3));
  function add(geo: T.BufferGeometry, points: Seat[]) {
    const mesh = new T.InstancedMesh(geo, shade, points.length);
    points.forEach((q, i) =>
      mesh.setMatrixAt(
        i,
        new T.Matrix4().makeRotationZ(q[5]).setPosition(q[2], q[3], q[4]),
      ),
    );
    scene.add(mesh);
  }
  add(chair, near);
  add(proxy, far);
  let yaw = Math.atan2(-eye.x, -eye.y),
    tilt = -Math.atan2(eye.z, Math.hypot(eye.x, eye.y)),
    pointer = false,
    ox = 0,
    oy = 0;
  const draw = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.lookAt(
      eye.x + Math.sin(yaw),
      eye.y + Math.cos(yaw),
      eye.z + Math.tan(tilt),
    );
    renderer.render(scene, camera);
  };
  const resize = new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    draw();
  });
  resize.observe(canvas);
  let raf = 0;
  const schedule = () => {
    if (!raf)
      raf = requestAnimationFrame(() => {
        raf = 0;
        draw();
      });
  };
  canvas.onpointerdown = (e) => {
    pointer = true;
    ox = e.clientX;
    oy = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!pointer) return;
    yaw -= (e.clientX - ox) * 0.004;
    tilt = T.MathUtils.clamp(tilt + (e.clientY - oy) * 0.003, -1.25, 1.15);
    ox = e.clientX;
    oy = e.clientY;
    schedule();
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    pointer = false;
  };
  canvas.onkeydown = (e) => {
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      yaw += e.key === "ArrowLeft" ? -0.15 : e.key === "ArrowRight" ? 0.15 : 0;
      tilt = T.MathUtils.clamp(
        tilt + (e.key === "ArrowDown" ? -0.1 : e.key === "ArrowUp" ? 0.1 : 0),
        -1.2,
        1.1,
      );
      draw();
    }
  };
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  draw();
  abort.addEventListener("abort", () => {
    cancelAnimationFrame(raf);
    resize.disconnect();
    [bowl, proxy, chair].forEach((g) => g.dispose());
    shade.dispose();
    scene.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
    });
    renderer.dispose();
  });
}
