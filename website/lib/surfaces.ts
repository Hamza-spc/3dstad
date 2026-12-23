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
// Signed distances in metres, shared by the aerial and seated cameras.
// Retain a subpixel fringe around paint at high viewing distances.
float boxStripe(vec2 q, vec2 halfSpan) {
  vec2 d=abs(q)-halfSpan;
  return abs(max(d.x,d.y));
}
float stripeDistance(vec2 uv){
  vec2 a=abs(uv);
  float d=min(a.x,boxStripe(uv,vec2(52.5,34.)));
  float r=length(a);
  d=min(d, min(abs(r-9.15),r-.066));
  vec2 goal=vec2(52.5-a.x,a.y);
  d=min(d,boxStripe(goal-vec2(8.25,0.),vec2(8.25,20.16)));
  d=min(d,boxStripe(goal-vec2(2.75,0.),vec2(2.75,9.16)));
  float penalty=length(goal-vec2(11.,0.));
  d=min(d,min(penalty-.055,max(abs(penalty-9.15),16.5-goal.x)));
  return min(d,abs(length(a-vec2(52.5,34.))-1.));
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
  bool grassPlane=p.z<-.005 && p.z>-.016 && base.g>base.r+.08 && base.g>base.b;
  bool whitePaint=abs(p.z)<.032 && distance(base,vec3(244.,246.,242.)/255.)<.003;
  if(grassPlane||whitePaint){
    vec2 uv=p.xy;
    vec2 a=abs(uv);
    float edge=max(a.x-52.5,a.y-34.);
    float grain=texture2D(grit,uv*vec2(.28,.47)).r-.5;
    float mottling=texture2D(grit,uv*.017).r-.5;
    float broad=texture2D(grit,uv*.0027+vec2(.61,.47)).r-.5;
    float bend=.022*mottling+.008*sin(uv.y*.59);
    float cut=smoothstep(-.10,.10,sin(uv.x*.598399+bend));
    float crossCut=smoothstep(-.16,.16,cos(uv.y*.646));
    float wear=exp(-.15*pow(abs(a.x-51.),2.)-.034*a.y*a.y)
       +.38*exp(-.053*dot(uv,uv))+.55*exp(-.32*pow(abs(a.x-41.5),2.)-.32*a.y*a.y);
    vec3 grass=mix(vec3(.043,.191,.049),vec3(.063,.253,.071),cut);
    grass=mix(grass,vec3(.145,.176,.06),clamp(wear*(.35+.32*mottling),0.,.65));
    grass*=.97+.059*crossCut+.42*grain+.27*mottling+.22*broad;
    grass=mix(grass,vec3(.025,.119,.082)*(.98+.28*mottling+.34*grain),
              .72*smoothstep(.76,3.65,edge+.5*mottling));
    float mark=stripeDistance(uv);
    // At a shallow seat angle the depth footprint is much longer than
    // the width of a pixel. Filter across a line, not down its length.
    vec2 dxUv=dFdx(uv), dyUv=dFdy(uv);
    float px=max(length(dxUv),length(dyUv));
    // Signed coordinates keep the footprint continuous across the paint.
    if(a.x<.9 && abs(length(uv)-9.15)>.45 && a.y<33.5)
      px=length(vec2(dxUv.x,dyUv.x));
    px=clamp(px,.015,1.1);
    float line=1.-smoothstep(.056-.20*px,.062+.79*px,mark);
    float chalk=line*(1.-smoothstep(.08,.12+px,edge))*(.93+.11*grain);
    vec3 field=mix(grass,vec3(.88,.91,.82),chalk);
    float wash=1.15-.33*smoothstep(18.,67.,length(uv))+.08*beams;
    float penumbra=smoothstep(-3.1,2.6,rim-18.*sunset);
    vec3 lighting=daylight ? fill*.56+lamp*(.55*penumbra+.045) : vec3(.65,.86,.78)*wash;
    vec2 q=vec2(a.x-53.5,max(0.,a.y-3.72));
    float frame=length(max(abs(q)-vec2(1.,0.),0.));
    float shadow=1.-.28*exp(-2.1*frame*frame);
    if(daylight){
      vec2 foot=uv-vec2(sign(uv.x)*52.5,sign(uv.y)*3.72);
      float h=clamp(foot.y,0.,3.85);
      shadow*=1.-.46*exp(-26.*pow(abs(foot.x-.47*h),2.)-12.*pow(abs(foot.y-h),2.));
    }
    return film(field*lighting*shadow*.70);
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
  // Recess under the backrest, raised edge and injection-moulded ribs.
  if(plastic && chair>.39 && dist<16.){
    float x=abs(chairPoint.x);
    float edge=smoothstep(.18,.22,x);
    float seat=smoothstep(.41,.48,chair)*(1.-smoothstep(.49,.57,chair));
    float rib=smoothstep(.56,.6,chair)*(1.-smoothstep(.74,.78,chair));
    float grooves=cos(165.*x);
    rgb*=1.+.11*edge+.036*rib*grooves;
    ao*=1.-.28*seat*smoothstep(.01,.145,chairPoint.y);
    rough=clamp(rough+.024*rib*grooves-.055*edge,.23,.5);
  }
  bool glass=!plastic && p.z>6. && up<.05 && base.b>base.r+.12 && luma<.34 && sat>.13;
  if(glass){
    float reflection=pow(1.-abs(dot(v,n)),3.);
    rgb*=.76+.52*reflection+.09*sin(3.4*p.z);
    rough=.19;
    metal=.65;
  }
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
  // Separate self-lit luminaires from the pale tensile roof membrane.
  bool lampPanel=distance(base,vec3(255.,242.,204.)/255.)<.003 ||
                 distance(base,vec3(234.,247.,255.)/255.)<.003;
  if(!plastic && (lampPanel || (luma>.88 && tunnel>0.)))c+=base*(daylight?.55:1.65);
  if(!plastic && !daylight && luma>.82 && p.z>6. && !lampPanel){
    float shafts=pow(max(0.,cos(atan(p.y,p.x)*24.)),6.);
    c*=.58+.18*beams;
    c+=vec3(.21,.112,.046)*shafts*exp(-.04*p.z);
  }
  if(plastic && base.g>.93 && base.b>.92 && base.r<.2)c+=vec3(.02,.36,.42);
  vec3 haze=daylight?mix(vec3(.76,.87,.98),vec3(1.,.64,.39),sunset):vec3(.11,.21,.35);
  return mix(film(c*.77),haze,(daylight?.145:.12)*smoothstep(32.,215.,dist));
}
`;
