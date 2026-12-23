import { venueBanks } from "./designs";
import * as T from "three";
import type { Seat } from "./model";

function decal(size: number, draw: (c: CanvasRenderingContext2D) => void) {
  const art = document.createElement("canvas");
  art.width = art.height = size;
  draw(art.getContext("2d")!);
  const map = new T.CanvasTexture(art);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// Reuse one baked occlusion footprint and one number atlas. Only nearby
// seats have decals. The number comes from the row inventory, not the GPU id.
export function chairDetails(scene: T.Scene, signal: AbortSignal) {
  const shade = decal(128, (c) => {
    const fill = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [d, a] of [
      [0, 0.85],
      [0.34, 0.67],
      [0.56, 0.32],
      [0.82, 0.13],
      [1, 0],
    ])
      fill.addColorStop(d, "rgba(3,12,24," + a + ")");
    c.fillStyle = fill;
    c.fillRect(0, 0, 128, 128);
  });
  const atlas = decal(512, (c) => {
    c.font = "bold 34px Arial";
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (let i = 0; i < 64; i++) {
      const x = (i % 8) * 64,
        y = Math.floor(i / 8) * 64;
      c.fillStyle = "#dae0df";
      c.beginPath();
      c.roundRect(x + 2, y + 8, 60, 48, 10);
      c.fill();
      c.fillStyle = "#122235";
      c.fillText(String(i + 1), x + 32, y + 34);
    }
  });
  const shadow = new T.InstancedMesh(
    new T.PlaneGeometry(0.68, 0.82),
    new T.MeshBasicMaterial({
      map: shade,
      transparent: true,
      depthWrite: false,
    }),
    2400,
  );
  const labelGeo = new T.PlaneGeometry(0.089, 0.08);
  const slot = new T.InstancedBufferAttribute(new Float32Array(1800), 1);
  labelGeo.setAttribute("numberSlot", slot);
  const labels = new T.InstancedMesh(
    labelGeo,
    new T.ShaderMaterial({
      uniforms: { atlas: { value: atlas } },
      vertexShader: `attribute float numberSlot;varying vec2 st;
      void main(){
        st=(uv+vec2(mod(numberSlot,8.),7.-floor(numberSlot/8.)))*.125;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
      fragmentShader: `uniform sampler2D atlas;varying vec2 st;
      void main(){vec4 col=texture2D(atlas,st);if(col.a<.46)discard;gl_FragColor=vec4(sqrt(col.rgb)*.91,1.);}`,
    }),
    slot.count,
  );
  shadow.frustumCulled = labels.frustumCulled = false;
  scene.add(shadow, labels);
  const back = new T.Matrix4()
    .makeRotationX(Math.PI / 2 - 0.36)
    .setPosition(0, 0.233, 0.82);
  back.multiply(new T.Matrix4().makeRotationY(Math.PI));
  const front = new T.Matrix4()
    .makeRotationX(Math.PI / 2 - 0.36)
    .setPosition(0, 0.188, 0.82);
  const floor = new T.Matrix4().makeTranslation(0, -0.035, 0.012);
  const world = new T.Matrix4(),
    local = new T.Matrix4();
  signal.addEventListener(
    "abort",
    () => {
      for (const m of [shadow, labels]) {
        m.geometry.dispose();
        m.material.dispose();
        m.dispose();
        scene.remove(m);
      }
      shade.dispose();
      atlas.dispose();
    },
    { once: true },
  );
  return {
    reset() {
      shadow.count = labels.count = 0;
    },
    place(q: Seat, dist2: number) {
      world.makeRotationZ(q[5]).setPosition(q[2], q[3], q[4]);
      if (shadow.count < shadow.instanceMatrix.count)
        shadow.setMatrixAt(
          shadow.count++,
          local.multiplyMatrices(world, floor),
        );
      if (dist2 > 42 || labels.count + 2 > slot.count || q[1] > 64) return;
      for (const face of [front, back]) {
        slot.setX(labels.count, q[1] - 1);
        labels.setMatrixAt(labels.count++, local.multiplyMatrices(world, face));
      }
    },
    commit() {
      slot.needsUpdate =
        labels.instanceMatrix.needsUpdate =
        shadow.instanceMatrix.needsUpdate =
          true;
    },
  };
}

// Nylon roof and side netting complete the existing rear grid. Sag is baked
// into the geometry so there is no cloth solver in the rendering loop.
export function matchEquipment(
  scene: T.Scene,
  roof: T.BufferGeometry,
  signal: AbortSignal,
  fixture: number,
) {
  const vertices: number[] = [];
  for (const sign of [-1, 1]) {
    for (let i = 0; i <= 48; i++) {
      const y = -3.72 + (7.44 * i) / 48;
      for (let j = 0; j < 6; j++)
        for (const k of [j, j + 1]) {
          const t = k / 6;
          vertices.push(
            sign * (52.5 + 2 * t),
            y,
            2.5 - 0.38 * t - 0.16 * Math.sin(Math.PI * t),
          );
        }
    }
    for (let j = 0; j < 13; j++) {
      const t = j / 13,
        x = sign * (52.5 + 2 * t),
        z = 2.5 - 0.38 * t - 0.16 * Math.sin(Math.PI * t);
      vertices.push(x, -3.72, z, x, 3.72, z);
      for (const y of [-3.72, 3.72]) vertices.push(x, y, 0, x, y, z);
    }
    for (const y of [-3.72, 3.72])
      for (let i = 1; i < 14; i++)
        for (let j = 0; j < 6; j++)
          for (const k of [j, j + 1]) {
            const t = k / 6;
            vertices.push(sign * (52.5 + 2 * t), y,
              (2.5 - 0.38 * t - 0.16 * Math.sin(Math.PI * t)) * i / 14);
          }
  }
  const net = new T.LineSegments(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.Float32BufferAttribute(vertices, 3),
    ),
    new T.LineBasicMaterial({
      color: 0xe2ede7,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  scene.add(net);
  const flare = decal(128, (c) => {
    const radial = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    radial.addColorStop(0, "white");
    radial.addColorStop(0.1, "#e3f4ffcf");
    radial.addColorStop(0.23, "#a0ceff51");
    radial.addColorStop(0.55, "#8fc6ff15");
    radial.addColorStop(1, "#659dff00");
    c.fillStyle = radial;
    c.fillRect(0, 0, 128, 128);
  });
  // Pick emitter locations directly from the roof's light-coloured lamp panels.
  const { color, position } = roof.attributes,
    lamps = new Map<string, number[]>();
  for (let i = 0; i < color.count; i++) {
    if (
      color.getX(i) < 0.99 ||
      color.getY(i) < 0.89 ||
      color.getZ(i) > 0.84 ||
      position.getZ(i) < 20
    )
      continue;
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const key = Math.round(x / 4) + "," + Math.round(y / 4);
    lamps.set(key, [x * 0.988, y * 0.988, z - 0.55]);
  }
  // Thin banks of cool light beneath the canopy, with soft shafts fading
  // toward the field. Group nearby lamps to bound additive overdraw.
  const shafts: number[] = [],
    uv: number[] = [],
    active = new Set<number>();
  const emitters = [...lamps.values()];
  // Add cool LED clusters to the overhangs, including Tangier where the
  // roof geometry contains no warm lamp vertices. Use the tier front edge.
  const banks = venueBanks(fixture);
  const upper = Math.max(1, ...banks.map((b) => b.level));
  for (const b of banks) {
    if (b.level !== upper || b.block % 3 !== 0) continue;
    const [a, c] = b.corners;
    for (const t of [0.4, 0.45, 0.5, 0.55, 0.6]) {
      const x = T.MathUtils.lerp(a[0], c[0], t) * 0.984;
      const y = T.MathUtils.lerp(a[1], c[1], t) * 0.984;
      const z = b.z - (fixture === 8 ? 1.47 : 2.21);
      lamps.set(b.block + "-" + t, [x, y, z]);
      if (t === 0.5) emitters.unshift([x, y, z]);
    }
  }
  for (const [x, y, z] of emitters) {
    const sector = Math.round((Math.atan2(y, x) * 12) / Math.PI);
    if (active.has(sector)) continue;
    active.add(sector);
    const l = Math.hypot(x, y);
    for (const [t, s] of [
      [0, -1],
      [1, -1],
      [1, 1],
      [0, -1],
      [1, 1],
      [0, 1],
    ]) {
      const width = (1.5 + t * 11) * s;
      shafts.push(
        x * (1 - 0.72 * t) + (width * y) / l,
        y * (1 - 0.72 * t) - (width * x) / l,
        z * (1 - 0.96 * t),
      );
      uv.push(s, t);
    }
  }
  const cone = new T.Mesh(
    new T.BufferGeometry()
      .setAttribute("position", new T.Float32BufferAttribute(shafts, 3))
      .setAttribute("uv", new T.Float32BufferAttribute(uv, 2)),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 st; void main(){
        float haze=pow(1.-abs(st.x),2.)*pow(max(0.,1.-st.y),2.);
        gl_FragColor=vec4(.48,.72,1.,.29*haze);
      }`,
    }),
  );
  scene.add(cone);
  const glow = new T.Points(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.Float32BufferAttribute([...lamps.values()].flat(), 3),
    ),
    new T.PointsMaterial({
      map: flare,
      size: 17,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  scene.add(glow);
  signal.addEventListener(
    "abort",
    () => {
      scene.remove(net, glow, cone);
      flare.dispose();
      for (const m of [net, glow, cone]) {
        m.geometry.dispose();
        m.material.dispose();
      }
    },
    { once: true },
  );
  return (tier: number) => {
    glow.visible =
      tier >= 2 && (!scene.userData.day || !!scene.userData.sunset);
    glow.material.opacity = scene.userData.sunset ? 0.46 : 0.87;
    cone.visible = glow.visible && tier >= 3 && !scene.userData.day;
    net.visible = tier >= 2;
  };
}
