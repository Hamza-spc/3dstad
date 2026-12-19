import * as T from "three";

// Render a depth-dependent soft focus only while the camera zooms at the gate.
// Use the same display colors as the scene. The waypoint is composited last.
export function focusPass(renderer: T.WebGLRenderer, signal: AbortSignal) {
  const size = renderer.getDrawingBufferSize(new T.Vector2());
  const depth = new T.DepthTexture(size.x, size.y);
  const target = new T.WebGLRenderTarget(size.x, size.y, {
    depthTexture: depth,
  });
  const plane = new T.PlaneGeometry(2, 2);
  const uniforms = {
    colorMap: { value: target.texture },
    depthMap: { value: depth },
    size: { value: size },
    lens: { value: new T.Vector4() },
  };
  const shader = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
    uniform sampler2D colorMap,depthMap;
    uniform vec2 size;
    uniform vec4 lens;
    varying vec2 st;
    void main(){
      float z=texture2D(depthMap,st).r;
      float dist=lens.x*lens.y/(lens.y-z*(lens.y-lens.x));
      float blur=lens.w*smoothstep(.12,.67,abs(1.-lens.z/dist));
      vec3 c=texture2D(colorMap,st).rgb*2.;
      for(int i=0;i<12;i++){
        float a=float(i)*2.39996;
        vec2 p=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/12.);
        c+=texture2D(colorMap,st+p*blur/size).rgb;
      }
      gl_FragColor=vec4(c/14.,1.);
    }`,
  });
  const quad = new T.Mesh(plane, shader);
  const camera = new T.Camera();
  quad.frustumCulled = false;
  signal.addEventListener(
    "abort",
    () => {
      plane.dispose();
      shader.dispose();
      target.dispose();
    },
    { once: true },
  );
  return {
    begin() {
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      renderer.setRenderTarget(target);
    },
    end(cam: T.PerspectiveCamera, seat: T.Vector3) {
      const strength = T.MathUtils.smoothstep(cam.zoom, 1, 1.85);
      uniforms.lens.value.set(
        cam.near,
        cam.far,
        cam.position.distanceTo(seat),
        strength * Math.min(5, size.y * 0.005),
      );
      renderer.setRenderTarget(null);
      renderer.render(quad, camera);
    },
  };
}
