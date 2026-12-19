import * as T from "three";
import { venueFor, venueBanks } from "./designs";
import type { Seat } from "./model";
import { atmosphere, graphicsKey } from "./day";

// Distant fans use one shared seated silhouette. Different blocks start
// their celebrations at different times, independent of inventory status.
function supporters(
  seats: Seat[],
  seat: Seat,
  tier: number,
  time: { value: number },
) {
  const vertices: number[] = [],
    parts: number[] = [],
    faces: number[] = [];
  function ring(z: number, w: number, d: number, part: number) {
    const start = vertices.length / 3;
    for (let j = 0; j < 5; j++) {
      const a = (j * 2 * Math.PI) / 5;
      vertices.push(w * Math.cos(a), d * Math.sin(a), z);
      parts.push(part);
      if (start) {
        const k = start + j,
          l = start + ((j + 1) % 5);
        faces.push(k - 5, l - 5, k, k, l - 5, l);
      }
    }
  }
  ring(0.46, 0.145, 0.1, 0);
  ring(0.91, 0.214, 0.146, 0);
  ring(1.003, 0.092, 0.09, 0);
  ring(1.075, 0.103, 0.115, 1);
  ring(1.17, 0.09, 0.098, 2);
  ring(1.216, 0.018, 0.025, 2);
  for (const side of [-1, 1]) {
    const k = vertices.length / 3;
    vertices.push(
      0.17 * side,
      0.02,
      0.96,
      0.16 * side,
      -0.087,
      0.81,
      0.21 * side,
      -0.22,
      0.68,
      0.24 * side,
      -0.19,
      0.76,
    );
    faces.push(k, k + 1, k + 2, k, k + 2, k + 3);
    parts.push(3, 3, 3, 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute("part", new T.Float32BufferAttribute(parts, 1));
  g.setIndex(faces);
  g.computeVertexNormals();
  const m = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { time },
    vertexShader: `
      attribute float part;
      varying vec3 tint;
      uniform float time;
      void main(){
        vec3 p=position;
        vec3 anchor=instanceMatrix[3].xyz;
        float seed=fract(dot(anchor.xy,vec2(1.317,2.47)));
        float beat=time*2.85+seed*13.;
        float wave=smoothstep(.68,.99,sin(time*.95+anchor.x*.089+anchor.y*.05+seed*.55));
        if(part>2.5){
          float a=-2.4*wave;
          vec2 r=p.yz-vec2(0.,.94);
          p.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*r+vec2(0.,.94);
        }
        p.z+=(.032*sin(beat)+.19*wave)*smoothstep(.48,1.,p.z);
        p.x+=.035*sin(beat*.71);
        vec3 skin=mix(vec3(.35,.20,.13),vec3(.93,.69,.47),seed);
        vec3 c=part<.5||part>2.5?instanceColor:part>1.5?vec3(.075,.063,.059):skin;
        tint=c*(.63+.32*abs(normal.z)+.1*seed);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec3 tint;void main(){gl_FragColor=vec4(tint,1.);}`,
  });
  const max = [0, 2600, 6400, 14500, 23500][tier];
  const mesh = new T.InstancedMesh(g, m, max);
  const transform = new T.Matrix4(),
    color = new T.Color();
  const palette = [
    0xe22940, 0xd10e27, 0x008554, 0xeae9dd, 0xc21a30, 0x7997b8, 0x182f41,
    0xf1c554,
  ];
  let seed = 2030;
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let count = 0;
  for (const q of seats) {
    if (
      rnd() > max / seats.length ||
      (q[2] - seat[2]) ** 2 + (q[3] - seat[3]) ** 2 < 36 ** 2
    )
      continue;
    if (count === max) break;
    transform.makeRotationZ(q[5]).setPosition(q[2], q[3] - 0.01, q[4]);
    mesh.setMatrixAt(count, transform);
    mesh.setColorAt(
      count++,
      color.setHex(
        palette[Math.floor(rnd() * palette.length)],
        T.LinearSRGBColorSpace,
      ),
    );
  }
  mesh.count = count;
  return mesh;
}

// Players jog shuttle runs on either half. Local +Y is forward. The
// alternating hip and shoulder rotations use the same stride phase.
function athletes(time: { value: number }) {
  const pos: number[] = [],
    tints: number[] = [],
    joints: number[] = [];
  function limb(a: number[], b: number[], r: number, paint: number, joint = 0) {
    const p = new T.Vector3(...a),
      end = new T.Vector3(...b),
      axis = end.clone().sub(p);
    const part = new T.CylinderGeometry(
      r * 0.86,
      r,
      axis.length(),
      6,
    ).toNonIndexed();
    part.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        axis.normalize(),
      ),
    );
    const mid = p.lerp(end, 0.5);
    part.translate(mid.x, mid.y, mid.z);
    pos.push(...part.attributes.position.array);
    for (let i = 0; i < part.attributes.position.count; i++) {
      tints.push(paint);
      joints.push(joint);
    }
    part.dispose();
  }
  limb([0, 0, 0.87], [0, 0.04, 1.48], 0.201, 1);
  limb([0, 0.04, 1.49], [0, 0.065, 1.765], 0.117, 2);
  limb([0, 0.065, 1.715], [0, 0.065, 1.803], 0.108, 3);
  for (const s of [-1, 1]) {
    const x = 0.102 * s;
    limb([x, 0, 0.91], [x, 0.028, 0.61], 0.102, 3, s);
    limb([x, 0.028, 0.61], [x, 0.035, 0.47], 0.078, 2, s);
    limb([x, 0.035, 0.47], [x, -0.049, 0.1], 0.069, 4, s);
    limb([x, -0.069, 0.065], [x, 0.124, 0.065], 0.061, 5, s);
    limb([2 * x, 0.03, 1.432], [2.42 * x, -0.044, 1.14], 0.075, 1, 2 * s);
    limb([2.42 * x, -0.044, 1.14], [2.33 * x, 0.19, 1.09], 0.056, 2, 2 * s);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("paint", new T.Float32BufferAttribute(tints, 1));
  g.setAttribute("joint", new T.Float32BufferAttribute(joints, 1));
  g.computeVertexNormals();
  const m = new T.ShaderMaterial({
    uniforms: { time },
    vertexShader: `
      attribute float joint,paint;
      varying vec3 colorKit;
      uniform float time;
      void main(){
        float i=float(gl_InstanceID);
        vec3 p=position;
        float t=time*.31+i*.38;
        float stride=sin(time*10.+i*3.1);
        if(abs(joint)>.5){
          bool leg=abs(joint)<1.5;
          float a=stride*joint*(leg?.57:-.21);
          float pivot=leg?.91:1.43;
          p.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*(p.yz-vec2(0.,pivot))+vec2(0.,pivot);
        }
        p.z+=abs(stride)*.047;
        float rot=1.5708*(1.-tanh(9.*cos(t)));
        p.xy=mat2(cos(rot),sin(rot),-sin(rot),cos(rot))*p.xy;
        p.y+=9.*sin(t);
        vec3 c=paint<1.5?(i<8.?vec3(.96,.08,.15):vec3(1.,.85,.11)):
          paint<2.5?vec3(.68,.42,.27):paint<3.5?vec3(.045,.12,.16):paint<4.5?vec3(.96):vec3(.22,.07,.08);
        colorKit=c*(.68+.32*abs(normal.z));
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec3 colorKit; void main(){gl_FragColor=vec4(colorKit,1.);}`,
  });
  const mesh = new T.InstancedMesh(g, m, 16);
  for (let i = 0; i < 16; i++)
    mesh.setMatrixAt(
      i,
      new T.Matrix4().makeTranslation(
        (i < 8 ? -1 : 1) * (16 + 2 * (i % 8)),
        (i % 2) * 4 - 2,
        0.012,
      ),
    );
  mesh.frustumCulled = false;
  return mesh;
}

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

function athleteShadows(time: { value: number }) {
  const material = new T.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 p;uniform float time;
      void main(){
        float i=float(gl_InstanceID);
        p=2.*uv-1.;
        vec3 foot=position+vec3(0.,9.*sin(time*.31+i*.38),0.);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(foot,1.);
      }`,
    fragmentShader: `varying vec2 p; void main(){gl_FragColor=vec4(.01,.04,.02,.64*(1.-smoothstep(.0,1.,dot(p,p))));}`,
  });
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(0.95, 1.46),
    material,
    16,
  );
  mesh.frustumCulled = false;
  return mesh;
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
  let meshes: T.InstancedMesh<T.BufferGeometry, T.Material>[] = [];
  let raf = 0,
    last = 0,
    profile = 0;
  function clear() {
    cancelAnimationFrame(raf);
    for (const mesh of meshes) {
      scene.remove(mesh);
      mesh.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
    }
    meshes = [];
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
    const runners = athletes(clock),
      shadows = athleteShadows(clock);
    shadows.instanceMatrix.copy(runners.instanceMatrix);
    meshes = [
      supporters(seats, seat, next, clock),
      runners,
      shadows,
      ...flags(anchors, clock),
      ...displays(design, clock),
    ];
    scene.add(...meshes);
    restart();
  }
  refresh();
  window.addEventListener(graphicsKey, refresh, { signal });
  document.addEventListener("visibilitychange", restart, { signal });
  motion.addEventListener("change", restart, { signal });
  signal.addEventListener("abort", clear, { once: true });
}
