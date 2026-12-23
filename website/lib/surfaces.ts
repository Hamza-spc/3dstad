import * as T from "three";
import { mediaUrl } from "./media";
import type { LightMode } from "./day";

// Fixed-format KTX2 baked by scripts/surface.mjs. Read only its native ETC2
// mip chain. Devices without ETC2 use a small uncompressed texture instead.
export async function loadGrain(signal: AbortSignal) {
  const res = await fetch(mediaUrl("/venues/surface.ktx2"), { signal });
  if (!res.ok) throw Error("Surface texture unavailable");
  const bytes = await res.arrayBuffer();
  const d = new DataView(bytes);
  const uint = (at: number) => d.getUint32(at, true);
  if (
    uint(0) !== 0x58544bab ||
    uint(12) !== 147 ||
    uint(20) !== 256 ||
    uint(24) !== 256 ||
    uint(40) !== 9 ||
    uint(44) !== 0
  )
    throw Error("Invalid ETC2 map");
  const levels = Array.from({ length: 9 }, (_, i) => {
    const width = 256 >> i;
    return {
      width,
      height: width,
      data: new Uint8Array(bytes, uint(80 + i * 24), uint(88 + i * 24)),
    };
  });
  const map = new T.CompressedTexture(levels, 256, 256, T.RGB_ETC2_Format);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

export function grainMap() {
  let value = 2030;
  const bytes = Uint8Array.from({ length: 128 * 128 }, () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return 64 + (value >>> 25);
  });
  const map = new T.DataTexture(bytes, 128, 128, T.RedFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

// A small procedural HDR panorama baked once per lighting change. Bright
// floodlights and the setting sun exceed 1.0 so specular highlights survive.
export function skyProbe(mode: LightMode) {
  const w = 128,
    h = 64,
    data = new Uint16Array(w * h * 4);
  const night = mode === "night",
    gold = mode === "sunset";
  const top = new T.Color(
    ...((night
      ? [0.02, 0.04, 0.12]
      : gold
        ? [0.22, 0.36, 0.63]
        : [0.31, 0.62, 1.08]) as [number, number, number]),
  );
  const horizon = new T.Color(
    ...((night
      ? [0.11, 0.18, 0.28]
      : gold
        ? [1.6, 0.62, 0.24]
        : [0.95, 1.04, 1.14]) as [number, number, number]),
  );
  const color = new T.Color();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = (x / w - 0.5) * Math.PI * 2,
        z = Math.sin((y / h - 0.5) * Math.PI);
      color.copy(horizon).lerp(top, Math.sqrt(Math.max(0, z)));
      if (z < 0) color.multiplyScalar(0.18);
      const light = night
        ? 4 *
          Math.exp(-120 * (z - 0.35) ** 2) *
          Math.max(0, Math.cos(a * 12)) ** 6
        : 8 *
          Math.exp(-160 * ((z - (gold ? 0.17 : 0.46)) ** 2 + (a + 2.01) ** 2));
      const i = (y * w + x) * 4;
      data[i] = T.DataUtils.toHalfFloat(color.r + light);
      data[i + 1] = T.DataUtils.toHalfFloat(
        color.g + light * (gold ? 0.57 : 1),
      );
      data[i + 2] = T.DataUtils.toHalfFloat(
        color.b + light * (gold ? 0.21 : 1),
      );
      data[i + 3] = T.DataUtils.toHalfFloat(1);
    }
  const map = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType);
  map.wrapS = T.RepeatWrapping;
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Inputs are the original display-referred venue colours. Convert to linear
// light for shading, then apply a filmic shoulder and output gamma once.
export const surfaces = `
uniform sampler2D grit, skyLight;
uniform float quality, sunset;
uniform vec3 gateOrigin, gateForward;
uniform bool inWalk;
const vec3 white=vec3(1.);
vec3 film(vec3 x) {
  return sqrt(clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.));
}
vec3 surface(vec3 p, vec3 normalDir, vec3 base, float chair) {
  vec3 n=normalize(normalDir);
  vec3 v=normalize(cameraPosition-p);
  if(dot(n,v)<0.)n=-n;
  float dist=length(cameraPosition-p);
  vec3 sun=normalize(vec3(-.47,-1.,mix(.63,.175,sunset)));
  vec3 lamp=mix(vec3(1.,.97,.87),vec3(1.6,.72,.31),sunset);
  float rim=p.y+34.+.24*p.x-.0048*p.x*p.x+1.32*p.z;
  float direct=mix(smoothstep(-.75,.75,rim-18.*sunset),1.,smoothstep(41.,46.,p.z));
  float beams=pow(max(0.,cos(atan(p.y,p.x)*12.+.5)),4.);
  vec3 fill=daylight?mix(vec3(.44,.59,.82),vec3(.29,.30,.46),sunset):vec3(.29,.4,.59);
  vec3 illuminant=daylight?lamp*direct:vec3(.69,.82,1.)*(.47+.53*beams);
  if(!daylight)sun=normalize(vec3(.34,-.35,1.));
  bool lawn=p.z<.005 && p.z>-.04 && base.g>base.r && abs(p.y)<37.6 && abs(p.x)<57.1;
  if(lawn){
    vec2 uv=p.xy;
    float fleck=texture2D(grit,uv*.21).r-.5;
    float variation=texture2D(grit,uv*.013).r-.5;
    float cut=.5+.5*sin(uv.x*.55116+.1*variation);
    vec3 grass=mix(vec3(.05,.256,.056),vec3(.119,.368,.077),smoothstep(.39,.61,cut));
    grass*=.93+.1*base.g+.44*fleck+.22*variation+.029*cos(uv.y*1.96);
    grass*=.973+.054*smoothstep(-.1,.1,cos(uv.y*.557));
    float wash=1.14-.34*smoothstep(18.,62.,length(uv))+.11*beams;
    vec3 turf=grass*(fill*.57+(daylight?illuminant*.57:vec3(.62,.83,.74)*wash));
    return film(turf*.73);
  }
  vec3 local=p-gateOrigin;
  float tunnel=0.;
  float depth=dot(local,gateForward);
  float across=dot(local.xy,vec2(-gateForward.y,gateForward.x));
  if(inWalk && abs(across)<8. && local.z>-.16 && local.z<4.3)
    tunnel=smoothstep(-.2,2.5,depth)*(1.-smoothstep(13.,16.,depth));
  float up=abs(n.z);
  vec2 uv=up>.65?p.xy:vec2(abs(n.x)>abs(n.y)?p.y:p.x,p.z);
  float grain=texture2D(grit,uv*.42).r-.5;
  float luma=dot(base,vec3(.25,.64,.11));
  float sat=max(base.r,max(base.g,base.b))-min(base.r,min(base.g,base.b));
  bool plastic=chair>=0.;
  bool concrete=!plastic && sat<.16 && luma>.25 && (luma<.85 || up>.9);
  float metal=(!plastic && sat<.115 && luma<.36) || (plastic && chair<.39) ? 1.:0.;
  float rough=plastic?.39:mix(concrete?.87:.63,.28,metal);
  if(quality>1.5 && dist<36.){
    vec2 dx=vec2(.00390625,0.);
    vec2 slope=vec2(texture2D(grit,uv*.42+dx).r,texture2D(grit,uv*.42+dx.yx).r)-(.5+grain);
    vec3 tangent=normalize(cross(n,up>.65?vec3(0,1,0):vec3(0,0,1)));
    n=normalize(n+(tangent*slope.x+cross(n,tangent)*slope.y)*(concrete?.47:.085));
    rough=clamp(rough+.12*grain,.19,.95);
  }
  vec3 rgb=base*base;
  if(plastic) rgb+=vec3(.014,.026,.048)*(.97-luma);
  if(concrete)rgb*=.94+.37*grain+.14*(texture2D(grit,uv*.048).r-.5);
  float ao=.68+.32*up;
  if(plastic)ao=(.47+.49*smoothstep(.08,.86,chair))*(.94+.06*up);
  if(tunnel>0.){
    float pool=pow(.5+.5*cos((depth-.5)*3.14159),2.);
    vec3 light=vec3(.66,.82,1.0)*(.38+.32*pool+.24*up);
    fill=mix(fill,light,tunnel);
    illuminant=mix(illuminant,vec3(.18,.25,.36)*pool,tunnel);
    float seam=min(abs(fract(depth)-.5),abs(fract(across)-.5));
    if(up>.9 && local.z<.1)rgb*=1.-.48*(1.-smoothstep(.002,.009,seam))*tunnel;
    ao*=1.-.34*tunnel*(1.-smoothstep(.0,.22,local.z))*(1.-up);
    float edge=exp(-9.*abs(abs(across)-1.57)-5.*abs(local.z-.25));
    rgb+=vec3(.21,.48,.7)*edge+vec3(.008,.014,.023)*tunnel;
  }
  float ndl=max(0.,dot(n,sun));
  vec3 c=rgb*(fill*(.72+.28*n.z)+illuminant*(.15+.78*ndl))*ao;
  if(dist<48. && quality>1.5){
    vec3 h=normalize(sun+v);
    float nv=max(dot(n,v),.001), nh=max(dot(n,h),0.);
    float a2=pow(rough,4.);
    float denom=nh*nh*(a2-1.)+1.;
    float D=a2/(3.14159*denom*denom);
    float k=(rough+1.)*(rough+1.)*.125;
    float G=ndl/(ndl*(1.-k)+k)*nv/(nv*(1.-k)+k);
    vec3 F0=mix(vec3(.035),rgb,metal);
    vec3 F=F0+(white-F0)*pow(1.-max(0.,dot(h,v)),5.);
    vec3 R=reflect(-v,n);
    vec3 env=texture2D(skyLight,vec2(.5+atan(R.y,R.x)/6.283185,.5+asin(clamp(R.z,-1.,1.))/3.14159)).rgb;
    vec3 spec=F*D*G/(4.*nv+.001)*illuminant;
    c+=(1.-smoothstep(13.,48.,dist))*(min(spec,vec3(1.5))+
      env*(F0+.22*pow(1.-nv,4.))*(1.-rough)*ao*(1.-.67*tunnel));
  }
  if(!plastic && luma>.88 && (tunnel>.0 || p.z>24.))c+=base*(daylight?.55:1.65);
  if(plastic && base.g>.93 && base.b>.92 && base.r<.2)c+=vec3(.02,.36,.42);
  vec3 haze=daylight?mix(vec3(.76,.87,.98),vec3(1.,.64,.39),sunset):vec3(.11,.21,.35);
  return mix(film(c*.77),haze,(daylight?.145:.12)*smoothstep(32.,215.,dist));
}
`;
