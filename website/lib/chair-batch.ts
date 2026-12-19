import * as T from "three";
import type { Seat } from "./model";

// A single hardware instance draws a tile of up to 256 small chairs. Drivers
// with high per-instance overhead no longer submit 115,000 tiny draws. Each
// texel stores one chair's real x, y, z and yaw instead of a 16-float matrix.
const width = 256;
export const chairTransform = `
#ifdef CHAIR_TILES
  attribute float slot;
  uniform sampler2D placements;
  uniform int populated;
  mat4 chairMatrix(){
    int col=int(slot);
    if(gl_InstanceID*${width}+col>=populated) return mat4(0.);
    vec4 a=texelFetch(placements,ivec2(col,gl_InstanceID),0);
    float c=cos(a.w), s=sin(a.w);
    return mat4(c,s,0.,0., -s,c,0.,0., 0.,0.,1.,0., a.xyz,1.);
  }
#elif defined(USE_INSTANCING)
  mat4 chairMatrix(){return instanceMatrix;}
#endif`;

function tile(source: T.BufferGeometry) {
  const g = new T.BufferGeometry();
  const n = source.attributes.position.count;
  for (const name of ["position", "color", "normal"]) {
    const input = source.attributes[name].array;
    const data = new Float32Array(width * input.length);
    for (let i = 0; i < width; i++) data.set(input, i * input.length);
    g.setAttribute(name, new T.BufferAttribute(data, 3));
  }
  const slots = new Float32Array(width * n);
  for (let i = 0; i < width; i++) slots.fill(i, i * n, (i + 1) * n);
  g.setAttribute("slot", new T.BufferAttribute(slots, 1));
  if (source.index) {
    const idx = source.index.array;
    const out = new Uint16Array(idx.length * width);
    for (let i = 0; i < width; i++)
      for (let j = 0; j < idx.length; j++)
        out[i * idx.length + j] = idx[j] + i * n;
    g.setIndex(new T.BufferAttribute(out, 1));
  }
  return g;
}

// Reserve exact per-chair matrices for nearby detailed meshes and for the
// software renderer. Tiled and regular meshes share one placement interface.
export class ChairBatch {
  readonly mesh: T.InstancedMesh<T.BufferGeometry, T.ShaderMaterial>;
  private readonly texture?: T.DataTexture;
  private readonly data?: Float32Array;
  private readonly matrix = new T.Matrix4();
  constructor(
    geometry: T.BufferGeometry,
    shade: T.ShaderMaterial,
    readonly capacity: number,
    gpu: boolean,
  ) {
    if (
      gpu &&
      capacity >= width &&
      geometry.attributes.position.count * width <= 65536
    ) {
      const rows = Math.ceil(capacity / width);
      this.data = new Float32Array(width * rows * 4);
      this.texture = new T.DataTexture(
        this.data,
        width,
        rows,
        T.RGBAFormat,
        T.FloatType,
      );
      const shader = shade.clone();
      shader.defines = { ...shader.defines, CHAIR_TILES: 1 };
      shader.uniforms = {
        ...shade.uniforms,
        placements: { value: this.texture },
        populated: { value: 0 },
      };
      this.mesh = new T.InstancedMesh(tile(geometry), shader, rows);
      geometry.dispose();
    } else {
      this.mesh = new T.InstancedMesh(geometry, shade, capacity);
    }
    this.mesh.frustumCulled = false;
  }
  place(i: number, q: Seat) {
    if (this.data) {
      const o = i * 4;
      this.data[o] = q[2];
      this.data[o + 1] = q[3];
      this.data[o + 2] = q[4];
      this.data[o + 3] = q[5];
    } else {
      this.mesh.setMatrixAt(
        i,
        this.matrix.makeRotationZ(q[5]).setPosition(q[2], q[3], q[4]),
      );
    }
  }
  commit(count: number) {
    if (this.texture) {
      this.mesh.count = Math.ceil(count / width);
      this.mesh.material.uniforms.populated.value = count;
      this.texture.needsUpdate = true;
    } else {
      this.mesh.count = count;
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    if (this.texture) {
      this.texture.dispose();
      this.mesh.material.dispose();
    }
  }
}
