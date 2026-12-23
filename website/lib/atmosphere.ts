import * as T from "three";
import { venueFor, venueBanks } from "./designs";
import type { Seat } from "./model";
import { atmosphere, graphicsKey } from "./day";

function flags(seats: Seat[], time: { value: number }) {
  const g = new T.PlaneGeometry(1.36, 0.89, 12, 3)
    .translate(0.68, 0.25, 0)
    .rotateX(Math.PI / 2);
  const m = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { time },
    vertexShader: `uniform float time;varying vec2 st;varying float fold;
      void main(){
        st=uv;vec3 p=position;
        float phase=time*2.6-uv.x*6.5+float(gl_InstanceID);
        p.y+=uv.x*.24*sin(phase);
        p.z+=uv.x*(.12*cos(phase)-.105);
        fold=.84+.16*cos(phase);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec2 st;varying float fold;
      void main(){
        vec2 p=(st-.5)*vec2(1.53,1.);
        float d=1.;
        for(int i=0;i<5;i++){
          float a=float(i)*2.513274;
          vec2 start=vec2(sin(a),cos(a))*.28;
          vec2 edge=vec2(sin(a+2.513274),cos(a+2.513274))*.28-start;
          d=min(d,length(p-start-edge*clamp(dot(p-start,edge)/dot(edge,edge),0.,1.)));
        }
        gl_FragColor=vec4(fold*mix(vec3(.015,.47,.27),vec3(.91,.07,.16),smoothstep(.011,.027,d)),1.);
      }`,
  });
  const mesh = new T.InstancedMesh(g, m, seats.length);
  const poles = new T.InstancedMesh(
    new T.CylinderGeometry(0.022, 0.022, 2.1, 5).rotateX(Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0xd2d7de }),
    seats.length,
  );
  seats.forEach((q, i) => {
    mesh.setMatrixAt(
      i,
      new T.Matrix4().makeRotationZ(q[5]).setPosition(q[2], q[3], q[4] + 1.92),
    );
    poles.setMatrixAt(
      i,
      new T.Matrix4().makeTranslation(q[2], q[3], q[4] + 1.55),
    );
  });
  return [mesh, poles] as const;
}

// Place one display over each goal end, just behind the highest bank.
// Use a venue welcome graphic to avoid inventing a live score or clock.
function displays(design: number, time: { value: number }) {
  const banks = venueBanks(design);
  const end = banks.reduce((best, s) =>
    s.corners[2][0] > best.corners[2][0] ? s : best,
  );
  const x = end.corners[2][0] + 0.8,
    z = end.z + (end.counts.length - 1) * end.rise + 4.9;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext("2d")!;
  const bg = ctx.createLinearGradient(0, 0, 1024, 384);
  bg.addColorStop(0, "#0a384c");
  bg.addColorStop(0.45, "#006151");
  bg.addColorStop(1, "#a7082e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 384);
  ctx.fillStyle = "#ffffff13";
  for (let i = -1; i < 9; i++) {
    ctx.beginPath();
    ctx.moveTo(142 * i, 0);
    ctx.lineTo(142 * i + 80, 0);
    ctx.lineTo(142 * i - 120, 384);
    ctx.lineTo(142 * i - 200, 384);
    ctx.fill();
  }
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.font = "bold 148px Arial";
  ctx.fillText(venueFor(design)!.city.toUpperCase(), 512, 214, 920);
  ctx.font = "bold 68px Arial";
  ctx.fillText("MOROCCO   /   2030", 512, 308);
  const map = new T.CanvasTexture(canvas);
  const panel = new T.InstancedMesh(
    new T.PlaneGeometry(16, 6).rotateX(Math.PI / 2),
    new T.ShaderMaterial({
      uniforms: { time, image: { value: map } },
      vertexShader: `varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 st; uniform sampler2D image; uniform float time;
        void main(){
          vec3 c=texture2D(image,st).rgb;
          float beam=fract(time*.115)*2.-.4;
          c+=.24*exp(-65.*pow(abs(st.x-st.y*.15-beam),2.));
          gl_FragColor=vec4(c,1.);
        }`,
    }),
    2,
  );
  panel.material.addEventListener("dispose", () => map.dispose());
  const frame = new T.InstancedMesh(
    new T.BoxGeometry(0.35, 16.5, 6.5),
    new T.MeshBasicMaterial({ color: 0x172038 }),
    2,
  );
  const rails = new T.InstancedMesh(
    new T.BoxGeometry(0.32, 0.44, 3.5),
    new T.MeshBasicMaterial({ color: 0x566172 }),
    4,
  );
  for (const i of [0, 1]) {
    const sign = 2 * i - 1;
    panel.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationZ((-sign * Math.PI) / 2)
        .setPosition(sign * x, 0, z),
    );
    frame.setMatrixAt(
      i,
      new T.Matrix4().makeTranslation(sign * (x + 0.21), 0, z),
    );
    for (const j of [0, 1])
      rails.setMatrixAt(
        i * 2 + j,
        new T.Matrix4().makeTranslation(sign * x, 5 * (2 * j - 1), z - 4.75),
      );
  }
  return [frame, panel, rails] as const;
}

export function matchday(
  scene: T.Scene,
  design: number,
  seats: Seat[],
  seat: Seat,
  signal: AbortSignal,
  tier: () => number,
  redraw: () => void,
  walking: () => boolean,
) {
  const clock = { value: 0 };
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  type Batch = T.InstancedMesh<T.BufferGeometry, T.Material>;
  let meshes: Batch[] = [];
  let raf = 0,
    last = 0,
    profile = 0;
  function release(items: Batch[]) {
    for (const mesh of items) {
      scene.remove(mesh);
      mesh.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
    }
    items.length = 0;
  }
  function clear() {
    cancelAnimationFrame(raf);
    release(meshes);
  }
  function tick(now: number) {
    if (signal.aborted || document.hidden || motion.matches || !meshes.length)
      return;
    if (now - last >= 1000 / [1, 8, 12, 18, 24][profile]) {
      last = now;
      clock.value = now * 0.001;
      if (!walking()) redraw();
    }
    raf = requestAnimationFrame(tick);
  }
  function restart() {
    cancelAnimationFrame(raf);
    if (meshes.length && !document.hidden && !motion.matches)
      raf = requestAnimationFrame(tick);
  }
  function refresh() {
    const next = atmosphere() ? tier() : 0;
    if (next === profile) return;
    clear();
    profile = next;
    if (!next) return;
    const anchors = seats.filter(
      (q, i) =>
        i % 1241 === 0 &&
        (q[2] - seat[2]) ** 2 + (q[3] - seat[3]) ** 2 > 50 ** 2,
    );
    meshes = [...flags(anchors, clock), ...displays(design, clock)];
    scene.add(...meshes);
    restart();
  }
  refresh();
  window.addEventListener(graphicsKey, refresh, { signal });
  document.addEventListener("visibilitychange", restart, { signal });
  motion.addEventListener("change", restart, { signal });
  signal.addEventListener("abort", clear, { once: true });
}
