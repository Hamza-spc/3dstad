import * as T from "three";

// Same meshes and camera on browsers without WebGL2. Small CPU depth buffer, no image substitution.
export function software(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  let width = 0,
    height = 0,
    pixels: ImageData,
    z: Float32Array;
  function setSize(w: number, h: number) {
    const scale = Math.min(1, 1024 / w, 760 / h);
    width = canvas.width = Math.max(1, Math.round(w * scale));
    height = canvas.height = Math.max(1, Math.round(h * scale));
    pixels = ctx!.createImageData(width, height);
    z = new Float32Array(width * height);
  }
  // Cache the visible ribbon pixels while the seat camera is stationary.
  const samples: number[] = [];
  let leds: Uint32Array | undefined;
  function scroll(phase: number) {
    if (!leds || !samples.length) return;
    const rgb = new Uint32Array(pixels.data.buffer);
    const offset = Math.floor(phase * 512);
    for (let k = 0; k < samples.length; k += 3)
      rgb[samples[k]] =
        leds[samples[k + 2] + ((samples[k + 1] + offset) & 511)];
    ctx!.putImageData(pixels, 0, 0);
  }
  function render(
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    boards?: T.BufferGeometry,
    strip?: HTMLCanvasElement,
    room?: { overlay: boolean },
  ) {
    samples.length = 0;
    let panel = false,
      u0 = 0;
    const start = new T.Vector3(),
      across = new T.Vector3(),
      vertical = new T.Vector3(),
      sample = new T.Vector3();
    const rgb = new Uint32Array(pixels.data.buffer);
    const day = scene.userData.day;
    const sunset = scene.userData.sunset;
    const skyRed = sunset ? 246 : day ? 196 : 9,
      skyGreen = sunset ? 172 : day ? 221 : 13,
      skyBlue = sunset ? 118 : day ? 247 : 26;
    if (!room?.overlay)
      rgb.fill(sunset ? 0xff76acf6 : day ? 0xfff7c589 : 0xff1b0d08);
    z.fill(0);
    camera.updateMatrixWorld();
    const mat = new T.Matrix4(),
      instance = new T.Matrix4(),
      f = height * 0.5 * camera.projectionMatrix.elements[5],
      centerX = width * 0.5 * (1 - camera.projectionMatrix.elements[8]),
      centerY = height * 0.5 * (1 + camera.projectionMatrix.elements[9]);
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3(),
      ab = new T.Vector3(),
      ac = new T.Vector3();
    const near = -camera.near;
    function tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, col: number) {
      const A = -1 / a.z,
        B = -1 / b.z,
        C = -1 / c.z;
      const x = centerX + f * a.x * A,
        y = centerY - f * a.y * A;
      const u = centerX + f * b.x * B,
        v = centerY - f * b.y * B;
      const i = centerX + f * c.x * C,
        j = centerY - f * c.y * C;
      const x0 = Math.max(0, Math.ceil(Math.min(x, u, i))),
        x1 = Math.min(width - 1, Math.floor(Math.max(x, u, i)));
      const y0 = Math.max(0, Math.ceil(Math.min(y, v, j))),
        y1 = Math.min(height - 1, Math.floor(Math.max(y, v, j)));
      if (x0 > x1 || y0 > y1) return;
      const den = (v - j) * (x - i) + (i - u) * (y - j);
      if (Math.abs(den) < 0.00001) return;
      for (let Y = y0; Y <= y1; Y++)
        for (let X = x0; X <= x1; X++) {
          const w1 = ((v - j) * (X - i) + (i - u) * (Y - j)) / den,
            w2 = ((j - y) * (X - i) + (x - i) * (Y - j)) / den;
          if (w1 < 0 || w2 < 0 || w1 + w2 > 1.000001) continue;
          const d = w1 * A + w2 * B + (1 - w1 - w2) * C,
            k = Y * width + X;
          if (d > z[k]) {
            if (panel) {
              sample
                .set((X - centerX) / f, (centerY - Y) / f, -1)
                .divideScalar(d)
                .sub(start);
              const u = u0 + sample.dot(across),
                v = sample.dot(vertical);
              samples.push(
                k,
                Math.floor(u * 512),
                512 * T.MathUtils.clamp(Math.floor((1 - v) * 40), 0, 39),
              );
            } else rgb[k] = col;
            z[k] = d;
          }
        }
    }
    function clipped(a: T.Vector3, b: T.Vector3, c: T.Vector3, col: number) {
      if (b.z > near) {
        if (c.z > near) return;
        ab.lerpVectors(c, a, (near - c.z) / (a.z - c.z));
        ac.lerpVectors(c, b, (near - c.z) / (b.z - c.z));
        tri(ab, ac, c, col);
      } else if (c.z > near) clipped(c, a, b, col);
      else {
        ab.lerpVectors(b, a, (near - b.z) / (a.z - b.z));
        ac.lerpVectors(c, a, (near - c.z) / (a.z - c.z));
        tri(ab, b, c, col);
        tri(ab, c, ac, col);
      }
    }
    const parts: T.Mesh[] = [];
    if (room) {
      scene.updateMatrixWorld();
      scene.traverseVisible((obj) => {
        if (obj instanceof T.Mesh && !obj.material.transparent) parts.push(obj);
      });
    }
    for (const mesh of room ? parts : (scene.children as T.Mesh[])) {
      if (!mesh.visible) continue;
      const geo = mesh.geometry,
        pos = geo.attributes.position.array,
        norm = geo.attributes.normal.array,
        color = geo.attributes.color?.array,
        ix = geo.index?.array;
      const m = mesh.material as T.MeshStandardMaterial;
      const flat = room
        ? m.color
            .clone()
            .add(
              m.emissive?.clone().multiplyScalar(m.emissiveIntensity) ??
                new T.Color(0),
            )
            .convertLinearToSRGB()
        : undefined;
      const group = mesh instanceof T.InstancedMesh;
      const total = group ? mesh.count : 1;
      for (let k = 0; k < total; k++) {
        if (group) {
          mesh.getMatrixAt(k, instance);
          mat.multiplyMatrices(camera.matrixWorldInverse, instance);
          if (mat.elements[14] > 1) continue;
          const d = -mat.elements[14];
          if (d > 2) {
            const x = centerX + (mat.elements[12] * f) / d,
              y = centerY - (mat.elements[13] * f) / d;
            const pad = (3 * f) / (d - 1);
            if (x < -pad || x > width + pad || y < -pad || y > height + pad)
              continue;
          }
        } else if (room)
          mat.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
        else mat.copy(camera.matrixWorldInverse);
        const limit = ix ? ix.length : pos.length / 3;
        for (let t = 0; t < limit; t += 3) {
          const offset = 3 * (ix ? ix[t] : t);
          a.fromArray(pos, offset).applyMatrix4(mat);
          b.fromArray(pos, 3 * (ix ? ix[t + 1] : t + 1)).applyMatrix4(mat);
          c.fromArray(pos, 3 * (ix ? ix[t + 2] : t + 2)).applyMatrix4(mat);
          if (a.z > near && b.z > near && c.z > near) continue;
          const r = flat?.r ?? color[offset],
            g = flat?.g ?? color[offset + 1],
            blue = flat?.b ?? color[offset + 2];
          const light =
            !group && r > 0.88 && g > 0.7
              ? 1
              : !group && pos[offset + 2] < 0.02 && g > r
                ? 0.97
                : 0.56 +
                  0.36 * Math.abs(norm[offset + 2]) +
                  0.09 * Math.abs(norm[offset]);
          const distance = group
            ? 0
            : Math.max(
                Math.abs(pos[offset]) - 54,
                Math.abs(pos[offset + 1]) - 34,
              );
          const fog = Math.max(0, Math.min(0.98, (distance - 85) / 160));
          const brightness =
            255 * (day ? 0.37 + 0.66 * light : light) * (1 - fog);
          const col =
            0xff000000 |
            Math.floor(Math.min(255, brightness * r + skyRed * fog)) |
            (Math.floor(
              Math.min(255, brightness * g * (sunset ? .88 : 1) + skyGreen * fog),
            ) <<
              8) |
            (Math.floor(
              Math.min(255, brightness * blue * (sunset ? .74 : 1) + skyBlue * fog),
            ) <<
              16);
          if (a.z > near) clipped(a, b, c, col);
          else if (b.z > near) clipped(b, c, a, col);
          else if (c.z > near) clipped(c, a, b, col);
          else tri(a, b, c, col);
        }
      }
    }
    if (boards && strip) {
      if (!leds) {
        const atlas = document.createElement("canvas");
        atlas.width = 512;
        atlas.height = 40;
        const paint = atlas.getContext("2d")!;
        paint.imageSmoothingQuality = "high";
        paint.drawImage(strip, 0, 0, 512, 40);
        leds = new Uint32Array(paint.getImageData(0, 0, 512, 40).data.buffer);
      }
      panel = true;
      const { position, uv } = boards.attributes;
      const indices = boards.index!.array;
      mat.copy(camera.matrixWorldInverse);
      for (let i = 0; i < indices.length; i += 6) {
        const j = indices[i + 1];
        start.fromBufferAttribute(position, j).applyMatrix4(mat);
        across
          .fromBufferAttribute(position, j + 2)
          .applyMatrix4(mat)
          .sub(start);
        vertical
          .fromBufferAttribute(position, j + 1)
          .applyMatrix4(mat)
          .sub(start);
        const side =
          sample.crossVectors(across, vertical).dot(start) > 0 ? 1 : -1;
        u0 = side * uv.getX(j);
        across.multiplyScalar(
          (side * (uv.getX(j + 2) - uv.getX(j))) / across.lengthSq(),
        );
        vertical.divideScalar(vertical.lengthSq());
        for (const t of [i, i + 3]) {
          a.fromBufferAttribute(position, indices[t]).applyMatrix4(mat);
          b.fromBufferAttribute(position, indices[t + 1]).applyMatrix4(mat);
          c.fromBufferAttribute(position, indices[t + 2]).applyMatrix4(mat);
          if (a.z > near) clipped(a, b, c, 0);
          else if (b.z > near) clipped(b, c, a, 0);
          else if (c.z > near) clipped(c, a, b, 0);
          else tri(a, b, c, 0);
        }
      }
      if (samples.length) return;
    }
    ctx!.putImageData(pixels, 0, 0);
  }
  return {
    setSize,
    render,
    renderRoom(scene: T.Scene, camera: T.PerspectiveCamera, overlay: boolean) {
      render(scene, camera, undefined, undefined, { overlay });
    },
    scroll,
    dispose() {},
    setPixelRatio(_d: number) {},
  };
}
