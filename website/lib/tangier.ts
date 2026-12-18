import * as T from "three";

// A view-dependent sky for the open ends. Project cloud layers onto planes
// above the stadium so the pattern stays fixed as the spectator looks around.
export function tangierSky(scene: T.Scene, signal: AbortSignal) {
  const geometry = new T.SphereGeometry(1, 24, 12);
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { day: { value: false } },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix)*position, 1.)).xyww;
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform bool day;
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
        if(!day) sky=mix(vec3(.102,.171,.29),vec3(.009,.022,.067),sqrt(h))+.041*mask;
        gl_FragColor=vec4(sky,1.);
      }`,
  });
  const sky = new T.Mesh(geometry, material);
  sky.frustumCulled = false;
  sky.onBeforeRender = () => { material.uniforms.day.value = scene.userData.day; };
  scene.add(sky);
  signal.addEventListener("abort", () => {
    geometry.dispose();
    material.dispose();
  }, { once: true });
}

// Analytic sunlight through the open rim. Both 3D views use the same world
// coordinates, including the shadow across the near technical area.
export const tangierLight = `
vec3 bowlLight(vec3 p, vec3 normalDir, vec3 base){
  vec3 n=normalize(normalDir);
  float sun=abs(dot(n,normalize(vec3(-.47,-1.,.53))));
  float rim=p.y+34.+.24*p.x-.0048*p.x*p.x+1.32*p.z;
  float light=mix(smoothstep(-.45,.45,rim),1.,smoothstep(43.,46.,p.z));
  float grain=fract(sin(dot(floor(p.xy*190.),vec2(18.31,12.44)))*441.54);
  bool grass=p.z<.016 && base.g>base.r;
  vec3 c;
  if(daylight){
    c=base*(vec3(.59,.65,.76)+vec3(.56,.48,.38)*sun*light+.052*light);
    if(grass) c=base*mix(vec3(.54,.61,.7),vec3(1.035,1.02,.89),light);
    c=mix(c,vec3(.80,.88,.96),.092*smoothstep(32.,200.,distance(cameraPosition,p)));
  }else{
    float wash=pow(max(0.,cos(atan(p.y,p.x)*12.+.5)),2.);
    c=base*(vec3(.66,.73,.86)+.18*abs(n.z)+.16*wash);
    if(grass) c=base*vec3(.8,1.,1.12);
    if(p.z>44.) c*=.8;
    if(p.z>45. && base.b>base.r+.12)c+=vec3(.23,.16,.055);
  }
  if(grass)c+=(grain-.5)*.069;
  return c;
}

vec3 chairLight(vec3 color,vec3 p,vec3 n,float h){
  float near=1.-smoothstep(5.,17.,distance(cameraPosition,p));
  vec3 v=normalize(cameraPosition-p);
  float rim=pow(1.-abs(dot(normalize(n),v)),3.);
  float ambient=.66+.24*smoothstep(.45,.94,h)+.15*abs(n.z);
  float highlight=.035*abs(n.z)+.11*rim+.044*smoothstep(.89,.94,h);
  return mix(color,ambient*color+vec3(.84,.94,1.)*highlight,near);
}
`;
