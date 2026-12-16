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
  function render(scene: T.Scene, camera: T.PerspectiveCamera) {
    const rgb = new Uint32Array(pixels.data.buffer);
    rgb.fill(0xff1b0d08);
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
    const near = -0.08;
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
            rgb[k] = col;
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
    for (const mesh of scene.children as T.Mesh[]) {
      if (!mesh.visible) continue;
      const geo = mesh.geometry,
        pos = geo.attributes.position.array,
        norm = geo.attributes.normal.array,
        color = geo.attributes.color.array,
        ix = geo.index?.array;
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
        } else mat.copy(camera.matrixWorldInverse);
        const limit = ix ? ix.length : pos.length / 3;
        for (let t = 0; t < limit; t += 3) {
          const offset = 3 * (ix ? ix[t] : t);
          a.fromArray(pos, offset).applyMatrix4(mat);
          b.fromArray(pos, 3 * (ix ? ix[t + 1] : t + 1)).applyMatrix4(mat);
          c.fromArray(pos, 3 * (ix ? ix[t + 2] : t + 2)).applyMatrix4(mat);
          if (a.z > near && b.z > near && c.z > near) continue;
          const r = color[offset],
            g = color[offset + 1],
            blue = color[offset + 2];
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
          const brightness = 255 * light * (1 - fog);
          const col =
            0xff000000 |
            Math.floor(brightness * r + 9 * fog) |
            (Math.floor(brightness * g + 13 * fog) << 8) |
            (Math.floor(brightness * blue + 26 * fog) << 16);
          if (a.z > near) clipped(a, b, c, col);
          else if (b.z > near) clipped(b, c, a, col);
          else if (c.z > near) clipped(c, a, b, col);
          else tri(a, b, c, col);
        }
      }
    }
    ctx!.putImageData(pixels, 0, 0);
  }
  return { setSize, render, dispose() {}, setPixelRatio(_d: number) {} };
}
