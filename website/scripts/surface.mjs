// Bake a tileable luminance/height map directly into ETC2's ETC1-compatible
// individual mode. No external texture pack or runtime transcoder required.
import { writeFile } from "node:fs/promises";
import * as ktx from "three/examples/jsm/libs/ktx-parse.module.js";

let seed = 2030;
const random = () =>
  ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const size = 256;
const file = ktx.createDefaultContainer();
file.vkFormat = ktx.VK_FORMAT_ETC2_R8G8B8_UNORM_BLOCK;
file.pixelWidth = file.pixelHeight = size;
const dfd = file.dataFormatDescriptor[0];
dfd.colorModel = ktx.KHR_DF_MODEL_ETC2;
dfd.transferFunction = ktx.KHR_DF_TRANSFER_LINEAR;
dfd.texelBlockDimension = [3, 3, 0, 0];
dfd.bytesPlane = [8, 0, 0, 0, 0, 0, 0, 0];
dfd.samples = [
  {
    bitOffset: 0,
    bitLength: 63,
    channelType: 2,
    samplePosition: [0, 0, 0, 0],
    sampleLower: 0,
    sampleUpper: 0xffffffff,
  },
];
let src = Float32Array.from(
  { length: size * size },
  () => 128 + 92 * (random() + random() - 1),
);
for (const stride of [4, 16, 32]) {
  const n = size / stride,
    lattice = Float32Array.from({ length: n * n }, () => random() - 0.5);
  const at = (i, j) => lattice[(j % n) * n + (i % n)];
  src.forEach((_, i) => {
    const x = (i % size) / stride,
      y = Math.floor(i / size) / stride;
    const u = Math.floor(x),
      v = Math.floor(y),
      a = x - u,
      b = y - v;
    src[i] +=
      37 *
      ((1 - b) * ((1 - a) * at(u, v) + a * at(u + 1, v)) +
        b * ((1 - a) * at(u, v + 1) + a * at(u + 1, v + 1)));
  });
}
for (let n = size; n >= 1; n /= 2) {
  const bytes = new Uint8Array(Math.ceil(n / 4) ** 2 * 8);
  const view = new DataView(bytes.buffer);
  const values =
    n >= 128 ? [13, 42, -13, -42] : n >= 64 ? [5, 17, -5, -17] : [2, 8, -2, -8];
  let p = 0;
  for (let y = 0; y < n; y += 4)
    for (let x = 0; x < n; x += 4) {
      let mask = 0,
        bases = 0;
      for (let half = 0; half < 2; half++) {
        const sample = (i) =>
          src[((y + (i % 4)) % n) * n + ((x + 2 * half + (i >> 2)) % n)];
        let sum = 0;
        for (let i = 0; i < 8; i++) sum += sample(i);
        const base = Math.round(sum / (8 * 17));
        bases = (bases << 4) | base;
        for (let i = 0; i < 8; i++) {
          const delta = sample(i) - base * 17;
          const code =
            (delta < 0 ? 2 : 0) +
            (Math.abs(delta) > (values[0] + values[1]) / 2 ? 1 : 0);
          const bit = half * 8 + i;
          mask |= ((code & 1) << bit) | ((code >> 1) << (16 + bit));
        }
      }
      bytes.fill(bases, p, p + 3);
      bytes[p + 3] = (n >= 128 ? 3 : n >= 64 ? 1 : 0) * 36;
      view.setUint32(p + 4, mask);
      p += 8;
    }
  file.levels.push({ levelData: bytes, uncompressedByteLength: bytes.length });
  if (n > 1)
    src = Float32Array.from({ length: (n * n) / 4 }, (_, i) => {
      const j = Math.floor(i / (n / 2)) * 2 * n + (i % (n / 2)) * 2;
      return (src[j] + src[j + 1] + src[j + n] + src[j + n + 1]) / 4;
    });
}
file.levelCount = file.levels.length;
await writeFile(
  new URL("../public/venues/surface.ktx2", import.meta.url),
  ktx.write(file),
);
