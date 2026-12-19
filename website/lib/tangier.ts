import * as T from "three";

// A view-dependent sky for the open ends. Project cloud layers onto planes
// above the stadium so the pattern stays fixed as the spectator looks around.
export function stadiumSky(scene: T.Scene, signal: AbortSignal) {
  const geometry = new T.SphereGeometry(1, 24, 12);
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { gold:{value:false}, day: { value: false } },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix)*position, 1.)).xyww;
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform bool day, gold;
      float hash(vec2 p) {
        vec3 v = fract(p.xyx * vec3(.1031,.103,.0973));
        v += dot(v, v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      float noise2d(vec2 p) {
        vec2 i=floor(p), t=fract(p);
        t=t*t*(3.-2.*t);
        return mix(mix(hash(i),hash(i+vec2(1,0)),t.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),t.x),t.y);
      }
      float clouds(vec2 p) {
        float f=0., amplitude=.52;
        for(int i=0;i<5;i++){
          f+=amplitude*noise2d(p);
          p=mat2(1.74,1.17,-1.17,1.74)*p;
          amplitude*=.5;
        }
        return f;
      }
      void main() {
        vec3 d=normalize(ray);
        float h=clamp(d.z,0.,1.);
        float sun=max(0.,dot(d,normalize(vec3(-.47,-1.,.53))));
        vec2 uv=d.xy/(h+.13);
        float cirrus=clouds(uv*vec2(6.,14.));
        float cloud=clouds(2.4*uv + .48*cirrus);
        float mask=smoothstep(.535,.73,cloud)*smoothstep(.02,.23,h);
        vec3 sky=mix(vec3(.96,.92,.87),vec3(.235,.49,.86),pow(h,.58));
        sky+=.27*(cirrus-.43)+.32*pow(sun,8.);
        sky=mix(sky,mix(vec3(.76,.79,.84),vec3(1.,.97,.92),smoothstep(.54,.72,cloud)),.91*mask);
        sky+=.6*pow(sun,160.)+.75*pow(sun,2500.);
        if(gold) {
          sky=mix(vec3(1.,.62,.35),vec3(.24,.32,.55),pow(h,.62));
          sky=mix(sky,vec3(.99,.53,.32),mask*.73);
          float sunset=max(0.,dot(d,normalize(vec3(-.47,-1.,.175))));
          sky+=vec3(1.,.56,.2)*(.48*pow(sunset,16.)+2.*pow(sunset,2200.));
        }
        if(!day) sky=mix(vec3(.102,.171,.29),vec3(.009,.022,.067),sqrt(h))+.041*mask;
        gl_FragColor=vec4(sky,1.);
      }`,
  });
  const sky = new T.Mesh(geometry, material);
  sky.frustumCulled = false;
  sky.onBeforeRender = () => { material.uniforms.day.value = scene.userData.day; material.uniforms.gold.value = !!scene.userData.sunset; };
  scene.add(sky);
  signal.addEventListener("abort", () => {
    geometry.dispose();
    material.dispose();
  }, { once: true });
}
