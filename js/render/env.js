// Sky, sun, moon, fog, image-based light and sea for the island, driven by a game clock.
// The sky and water shaders come from the approved look mockup; the sun now follows the NOAA solar position
// (js/sim/sun.js) and the sky's colours blend between keyframes by the sun's height. The mockup's golden-hour key sits
// at the elevation its sun had (9.3 deg; 19:42 on 15 July is 8.2 deg by NOAA), and the direct sun's colour is its
// transmittance through a Rayleigh and aerosol atmosphere at the NOAA air mass (js/sim/world/lighting.js sunColour),
// relative to the approved midday colour: golden and saturated low down, unchanged at midday.
// After dark the sea shows glints and streaks of the lanterns by the shore (setGlint: the nearest sixteen, set by
// js/game/systems/light.js), a specular term on the wave normals with the lanterns' intensity by angle.
// Weather (setWeather, from js/game/systems/weather.js): overcast fills the sky with grey cloud, hides the sun's disc and
// glow and dims the direct sun (the sky's light then comes from the re-baked grey sky), the fog thickens and greys in rain;
// at overcast 0 and no rain nothing changes. The sea (setSea) is the boats' sea: the three swells of js/sim/boat.js
// seaSample from the sea state's Hs, period and direction, cut by the harbour's shelter (boat.js seaShelter) and near the
// shore, displace a camera-centred grid (fading out with distance, where a vertex would alias) and tilt the normals;
// the wind roughens the small waves and breaks whitecaps over the share Monahan's law gives (js/sim/weather.js whitecap).
// Layers: 0 = reflected in the sea, 1 = characters and small plants, 2 = details and ground surfaces (not reflected).
// Graphics settings (systems/settings.js): setShadow(px) resizes the sun's shadow map (the old one disposed), or with 0
// stops the shadow pass and clears the map once (every surface then reads lit; no material changes its program);
// clearReflection() blanks the sea's mirror when its pass is switched off (as ?norefl leaves it).
import * as THREE from 'three';
import { islandSun } from '../sim/sun.js';
import { SEA_SWELLS, SEA_NORM as SEA_NORM_, HARBOUR_SHELTER } from '../sim/boat.js';
import { sunColour } from '../sim/world/lighting.js';
import { LAMP_GLSL } from './lampmap.js';

const NOISE = `float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=.5; } return s; }`;

// sky keyframes by sun elevation (deg); colours are linear RGB
const NOON_SUN = [1, 0.97, 0.9];   // the approved midday sun colour (the e = 55 key), which sunColour is relative to
const KEYS = [
  { e: -14, sunCol: [0.55, 0.68, 1.0], sunI: 0.28, zen: [0.004, 0.008, 0.022], hor: [0.02, 0.03, 0.06], glow: [0.1, 0.14, 0.25], cl: [0.08, 0.1, 0.16], cs: [0.01, 0.012, 0.02], cloud: 0.4, disc: 0, fog: [0.012, 0.018, 0.035], fogD: 0.0009, exp: 1.3, env: 0.45, deep: [0.004, 0.012, 0.02], shal: [0.01, 0.04, 0.05], amb: 0.3, spec: 0.5, chop: 0.6, night: 1 },
  { e: -5, sunCol: [0.75, 0.55, 0.6], sunI: 0.4, zen: [0.03, 0.06, 0.16], hor: [0.33, 0.2, 0.2], glow: [0.8, 0.35, 0.15], cl: [0.45, 0.28, 0.3], cs: [0.07, 0.06, 0.09], cloud: 0.5, disc: 4, fog: [0.16, 0.13, 0.16], fogD: 0.001, exp: 1.05, env: 0.6, deep: [0.006, 0.03, 0.05], shal: [0.02, 0.1, 0.12], amb: 0.35, spec: 0.7, chop: 0.7, night: 0.7 },
  { e: 3, sunCol: [1.0, 0.6, 0.32], sunI: 4.4, zen: [0.11, 0.23, 0.50], hor: [0.72, 0.46, 0.27], glow: [1.0, 0.5, 0.18], cl: [1.0, 0.66, 0.42], cs: [0.36, 0.30, 0.38], cloud: 0.55, disc: 40, fog: [0.66, 0.47, 0.32], fogD: 0.0009, exp: 0.82, env: 1.0, deep: [0.015, 0.07, 0.10], shal: [0.05, 0.24, 0.24], amb: 0.55, spec: 1, chop: 0.7, night: 0 },
  // the approved mockup's golden hour, at its own sun elevation (9.3 deg)
  { e: 9.3, sunCol: [1.0, 0.6, 0.32], sunI: 4.8, zen: [0.11, 0.23, 0.50], hor: [0.72, 0.46, 0.27], glow: [1.0, 0.5, 0.18], cl: [1.0, 0.66, 0.42], cs: [0.36, 0.30, 0.38], cloud: 0.6, disc: 40, fog: [0.66, 0.47, 0.32], fogD: 0.0011, exp: 0.82, env: 1.0, deep: [0.015, 0.07, 0.10], shal: [0.05, 0.24, 0.24], amb: 0.55, spec: 1, chop: 0.7, night: 0 },
  { e: 25, sunCol: [1, 0.92, 0.78], sunI: 5.0, zen: [0.09, 0.27, 0.66], hor: [0.60, 0.74, 0.90], glow: [1, 0.9, 0.7], cl: [1, 0.98, 0.94], cs: [0.6, 0.66, 0.76], cloud: 0.46, disc: 40, fog: [0.62, 0.74, 0.88], fogD: 0.0006, exp: 0.72, env: 1.0, deep: [0.01, 0.085, 0.19], shal: [0.03, 0.38, 0.40], amb: 1, spec: 1, chop: 1.0, night: 0 },
  { e: 55, sunCol: [1, 0.97, 0.9], sunI: 5.2, zen: [0.09, 0.26, 0.66], hor: [0.52, 0.70, 0.90], glow: [1, 0.95, 0.85], cl: [1, 1, 1], cs: [0.62, 0.68, 0.78], cloud: 0.42, disc: 40, fog: [0.58, 0.72, 0.88], fogD: 0.0005, exp: 0.7, env: 1.0, deep: [0.01, 0.08, 0.18], shal: [0.03, 0.36, 0.38], amb: 1, spec: 1, chop: 0.8, night: 0 },
];
function blend(e) {
  if (e <= KEYS[0].e) return KEYS[0]; if (e >= KEYS[KEYS.length - 1].e) return KEYS[KEYS.length - 1];
  let i = 1; while (KEYS[i].e < e) i++;
  const a = KEYS[i - 1], b = KEYS[i], t = (e - a.e) / (b.e - a.e), o = {};
  for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map((v, j) => v + (b[k][j] - v) * t) : a[k] + (b[k] - a[k]) * t;
  return o;
}
export const MOON_DIR = new THREE.Vector3(0.35, 0.5, 0.79).normalize();
const G = 9.80665, f6 = (v) => (+v).toFixed(6);
// the swells as GLSL: uSw[i] = (k_x, k_z, phase now, amplitude) set each frame by setSea; seaSwell(p, dist) returns the
// elevation and its slope (d/dx, d/dz); the slope fades with distance as the mockup's small waves do (a wave of length L
// by 70 L); seaShelter is boat.js seaShelter
export const SEA_GLSL = `uniform vec4 uSw[3]; uniform vec4 uShel; uniform float uShelK;
float seaShelter(vec2 p){ float d = length(p - uShel.xy); return d < uShel.z ? uShelK : d > uShel.w ? 1.0 : uShelK + (1.0 - uShelK) * (d - uShel.z) / (uShel.w - uShel.z); }
vec3 seaSwell(vec2 p, float dist){ vec3 r = vec3(0.0); float ph, k;
${[0, 1, 2].map((i) => `  ph = dot(uSw[${i}].xy, p) + uSw[${i}].z; k = length(uSw[${i}].xy); r.x += uSw[${i}].w * cos(ph); r.yz -= uSw[${i}].w * sin(ph) * uSw[${i}].xy / (1.0 + pow(dist * k / ${f6(2 * Math.PI * 70)}, 2.0));`).join('\n')}
  return r; }
`;
// the sea's grid: rings round the camera, each 6 % wider than the last (fine near, coarse far), out past the old plane's corners
function seaGeometry(seg = 128, r1 = 6400, f = 1.06) {
  const radii = [0]; for (let r = 0.8; r < r1; r *= f) radii.push(r); radii.push(r1);
  const nR = radii.length, pos = new Float32Array((1 + (nR - 1) * seg) * 3), idx = [];
  for (let k = 1; k < nR; k++) for (let j = 0; j < seg; j++) { const a = (j / seg) * 2 * Math.PI, o = (1 + (k - 1) * seg + j) * 3; pos[o] = Math.cos(a) * radii[k]; pos[o + 2] = Math.sin(a) * radii[k]; }
  const v = (k, j) => (k === 0 ? 0 : 1 + (k - 1) * seg + (j % seg));
  for (let j = 0; j < seg; j++) idx.push(0, v(1, j + 1), v(1, j));
  for (let k = 1; k < nR - 1; k++) for (let j = 0; j < seg; j++) { const a = v(k, j), b = v(k, j + 1), c = v(k + 1, j), d = v(k + 1, j + 1); idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), r1 + 10); return g;
}
// the whitecaps' noise (vn below, two octaves) as numbers: its quantiles, so a coverage maps to a threshold
const NQ = (() => {
  const fr = (x) => x - Math.floor(x), h21 = (x, y) => { x = fr(x * 123.34); y = fr(y * 456.21); const d = x * (x + 45.32) + y * (y + 45.32); x += d; y += d; return fr(x * y); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, w = y - j; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); const a = h21(i, j), b = h21(i + 1, j), c = h21(i, j + 1), d = h21(i + 1, j + 1); return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * w; };
  const s = new Float64Array(8192); for (let n = 0; n < 8192; n++) { const x = (n % 128) * 0.731 + 3.1, y = Math.floor(n / 128) * 0.917 + 7.3; s[n] = vn(x, y) * 0.65 + vn(x * 2.3 + 5.2, y * 2.3 + 5.2) * 0.35; }
  return s.sort();
})();
const wcThreshold = (cover) => NQ[Math.max(0, Math.min(NQ.length - 1, Math.floor((1 - cover) * NQ.length)))];
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
// the sky's keys under cloud (ov 0..1) and in rain (0..1): a grey sky as bright as the clear horizon was, no sun disc or
// glow, the direct sun dimmed, the fog thicker and grey; a new object (the keys are left alone)
function weatherKey(T, ov, rain) {
  const o = { ...T }, Gy = lum(T.hor) * (0.95 - 0.25 * rain), mixv = (a, b, t) => a.map((v, j) => v + (b[j] - v) * t);
  o.zen = mixv(T.zen, [Gy * 0.9, Gy * 0.93, Gy], ov); o.hor = mixv(T.hor, [Gy * 1.04, Gy * 1.05, Gy * 1.08], ov);
  o.glow = T.glow.map((v) => v * (1 - ov)); o.cloud = T.cloud + (1.12 - T.cloud) * ov; o.disc = T.disc * (1 - ov) * (1 - ov);
  o.cl = mixv(T.cl, [Gy * 1.08, Gy * 1.1, Gy * 1.14], ov); o.cs = mixv(T.cs, [Gy * 0.56, Gy * 0.58, Gy * 0.62], ov);
  o.sunI = T.sunI * (1 - 0.94 * ov); o.env = T.env * (1 + 0.35 * ov);
  o.fog = mixv(T.fog, o.hor, Math.max(ov, rain)); o.fogD = T.fogD * (1 + 0.8 * ov + 2.5 * rain);
  // the sea under cloud: darker and greyer (the blue and turquoise are the sun's)
  const grey = (c, k) => { const l = lum(c); return c.map((v) => (v + (l - v) * 0.6 * ov) * (1 - k * ov)); };
  o.deep = grey(T.deep, 0.35); o.shal = grey(T.shal, 0.5); o.spec = T.spec * (1 - ov);
  return o;
}

export function createEnv({ renderer, scene, isl }) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e5); renderer.clippingPlanes = [clipPlane];
  scene.fog = new THREE.FogExp2(0xffffff, 0.0006);
  const sun = new THREE.DirectionalLight(0xffffff, 4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 700 }); sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.camera.layers.enable(1); sun.shadow.camera.layers.enable(2);
  const hemi = new THREE.HemisphereLight(0x8fa6ff, 0x20242c, 0);
  scene.add(sun, sun.target, hemi);

  // ---- sky dome ----
  const skyU = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Vector3() }, uZen: { value: new THREE.Vector3() }, uHor: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() }, uCl: { value: new THREE.Vector3() }, uCs: { value: new THREE.Vector3() }, uDisc: { value: 30 }, uNight: { value: 0 }, uCloud: { value: 0.5 }, uTime: { value: 0 } };
  const skyMat = new THREE.ShaderMaterial({ uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 uSun,uSunCol,uZen,uHor,uGlow,uCl,uCs; uniform float uDisc,uNight,uCloud,uTime; varying vec3 vDir; ${NOISE}
    void main(){ vec3 d=normalize(vDir); float h=max(d.y,0.); vec3 c=mix(uHor,uZen,pow(h,0.5)); float sd=max(dot(d,uSun),0.);
      c+=uGlow*(pow(sd,6.)*0.14+pow(sd,40.)*0.3+pow(sd,500.)*1.3)*(1.-0.5*h);
      if(d.y>0.){ vec2 p=d.xz/(d.y+0.08); float n=fbm(p*0.55+vec2(uTime*0.004,0.)); float cl=smoothstep(1.-uCloud,1.-uCloud+0.34,n)*smoothstep(0.,0.12,d.y);
        vec3 cc=mix(uCs,uCl,smoothstep(0.35,0.85,n))+uGlow*pow(sd,8.)*0.5; c=mix(c,cc,cl*0.82);
        if(uNight>0.3){ vec3 sp=d*420.; vec3 q=floor(sp); float s=fract(sin(dot(q,vec3(12.9898,78.233,37.719)))*43758.5453); float pt=1.-smoothstep(0.05,0.26,length(fract(sp)-0.5)); c+=vec3(0.8,0.9,1.)*step(0.985,s)*pt*(0.25+0.75*fract(s*91.7))*smoothstep(0.,0.2,d.y)*(1.-cl)*0.8*smoothstep(0.3,1.,uNight); } }
      c+=uSunCol*uDisc*smoothstep(0.99992,0.99997,sd);
      c=mix(uHor*0.62,c,smoothstep(-0.1,0.,d.y));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const skyGeo = new THREE.SphereGeometry(4500, 32, 16), sky = new THREE.Mesh(skyGeo, skyMat); sky.frustumCulled = false; sky.renderOrder = 10; scene.add(sky);
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(skyGeo, skyMat));
  const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;

  // ---- sea: distance offshore from the island's real coastline, as a texture ----
  const CX = 2400, CZ = 1800, CS = 8, TW = (2 * CX) / CS, TH = (2 * CZ) / CS, off = new Uint8Array(TW * TH);
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) { const x = -CX + (i + 0.5) * CS, z = -CZ + (j + 0.5) * CS, d = i === 0 || j === 0 || i === TW - 1 || j === TH - 1 ? 255 : -isl.coastDist(x, z); off[j * TW + i] = Math.max(0, Math.min(255, Math.round(d))); }
  const coastTex = new THREE.DataTexture(off, TW, TH, THREE.RedFormat, THREE.UnsignedByteType); coastTex.magFilter = coastTex.minFilter = THREE.LinearFilter; coastTex.needsUpdate = true;
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
  // the reflection renders exactly like the screen (tone mapped, sRGB) so no material swaps shader between passes
  rt.isXRRenderTarget = true; rt.texture.colorSpace = THREE.SRGBColorSpace;
  const waterU = { uGlint: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) }, uGlintCol: { value: new THREE.Vector3() }, tRefl: { value: rt.texture }, tCoast: { value: coastTex }, uCoast: { value: new THREE.Vector4(CX, CZ, 2 * CX, 2 * CZ) }, uRes: { value: new THREE.Vector2(1, 1) }, uSun: skyU.uSun, uSunCol: { value: new THREE.Vector3() }, uDeep: { value: new THREE.Vector3() }, uShal: { value: new THREE.Vector3() }, uFog: { value: new THREE.Vector3() }, uTime: skyU.uTime, uFogD: { value: 0.001 }, uSpec: { value: 1 }, uChop: { value: 1 }, uAmb: { value: 1 },
    uSw: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uShel: { value: new THREE.Vector4(HARBOUR_SHELTER.x, HARBOUR_SHELTER.z, HARBOUR_SHELTER.r0, HARBOUR_SHELTER.r1) }, uShelK: { value: HARBOUR_SHELTER.k },
    uSeaFar: { value: 200 }, uHsA: { value: 0 }, uWc: { value: new THREE.Vector4(1, 0, 1, 0) } };
  const water = new THREE.Mesh(seaGeometry(), new THREE.ShaderMaterial({ uniforms: waterU, fog: false,
    vertexShader: `uniform sampler2D tCoast; uniform vec4 uCoast; uniform float uSeaFar; varying vec3 vW; varying float vSeaA;
    ${SEA_GLSL}
    void main(){ vec4 w=modelMatrix*vec4(position,1.); float A=0.;
      if(uSw[0].w>0.){ float off=texture2D(tCoast,(w.xz+uCoast.xy)/uCoast.zw).r*255.; A=seaShelter(w.xz)*smoothstep(1.,14.,off);
        w.y+=A*(1.-smoothstep(uSeaFar*0.6,uSeaFar,length(w.xz-cameraPosition.xz)))*seaSwell(w.xz,0.).x; }
      vW=w.xyz; vSeaA=A; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D tRefl, tCoast; uniform vec4 uCoast; uniform vec2 uRes; uniform vec3 uSun,uSunCol,uDeep,uShal,uFog; uniform float uTime,uFogD,uSpec,uChop,uAmb; varying vec3 vW; varying float vSeaA;
    uniform vec4 uGlint[16]; uniform vec3 uGlintCol; uniform float uHsA; uniform vec4 uWc;
    ${LAMP_GLSL}${SEA_GLSL}${NOISE}
    void wv(inout vec2 g, vec2 p, vec2 dir, float len, float st, float t, float dist){ vec2 k=normalize(dir)*(6.2832/len); float f=1./(1.+pow(dist/(len*70.),2.)); g+=st*f*normalize(dir)*cos(dot(k,p)+t*sqrt(61.64/len)); }
    void main(){ vec3 Vv=cameraPosition-vW; float dist=length(Vv); vec3 V=Vv/dist; vec2 p=vW.xz; float t=uTime;
      p+=1.6*vec2(sin(p.y*0.13+t*0.11),sin(p.x*0.11-t*0.09)); vec2 g=vec2(0.);
      wv(g,p,vec2(1.,0.3),11.,0.035,t,dist); wv(g,p,vec2(0.6,0.8),6.3,0.045,t,dist); wv(g,p,vec2(-0.4,0.9),3.7,0.055,t,dist); wv(g,p,vec2(0.9,-0.4),2.2,0.06,t,dist);
      wv(g,p,vec2(0.2,1.),1.3,0.06,t,dist); wv(g,p,vec2(-0.8,0.5),0.8,0.055,t,dist); wv(g,p,vec2(0.5,-0.9),0.47,0.05,t,dist); wv(g,p,vec2(-0.3,-1.),0.29,0.04,t,dist);
      g*=uChop; vec3 sw=vSeaA>0.? seaSwell(vW.xz,dist)*vSeaA : vec3(0.); g+=sw.yz; vec3 n=normalize(vec3(-g.x,1.,-g.y));
      float F=0.02+0.98*pow(1.-max(dot(n,V),0.),5.); F=clamp(F,0.,0.96);
      vec2 suv=gl_FragCoord.xy/uRes; vec2 ruv=vec2(suv.x,1.-suv.y)+vec2(g.x*0.22,g.y*0.5)/(1.+dist*0.012); ruv=clamp(ruv,vec2(0.002),vec2(0.998));
      vec3 refl=texture2D(tRefl,ruv).rgb;
      float d=texture2D(tCoast,(vW.xz+uCoast.xy)/uCoast.zw).r*255.;          // metres offshore
      float sh=0.9*exp(-d/22.);
      vec3 col=mix(uDeep,uShal,sh)*uAmb*(1.-F);
      vec3 R=reflect(-V,n); float sdr=max(dot(R,uSun),0.); col+=uSunCol*uSpec*(pow(sdr,1100.)*7.+pow(sdr,140.)*0.3);
      // lanterns by the shore: illuminance at the water times a normalised Blinn-Phong lobe on the wave normal (the
      // waves' spread of slopes draws each lantern out into a streak toward the viewer)
      vec3 gs=vec3(0.);
      for(int i=0;i<16;i++){ vec4 G=uGlint[i]; if(G.w<=0.) break; vec3 ld=G.xyz-vW; float d2=dot(ld,ld); vec3 l=ld*inversesqrt(d2);
        if(dot(R,l)<0.93) continue;   // outside the lobe (n.h < 0.98 there): most of the sea for most lanterns
        vec3 hv=normalize(l+V); float fr=0.02+0.98*pow(1.-max(dot(hv,V),0.),5.); gs+=vec3(G.w*lampShape(l.y)/(d2+0.25)*max(dot(n,l),0.)*fr*pow(max(dot(n,hv),0.),900.)*36.); }
      col+=uGlintCol*gs;
      float fm=(1.-smoothstep(0.3,3.5,d+0.9*sin(vW.x*0.35+t*0.9)))*(0.55+0.45*sin(vW.x*1.7+t*1.3)*sin(vW.z*1.3-t));
      float fa=clamp(fm,0.,1.)*0.7, fogK=1.-exp(-dist*uFogD);
      // whitecaps: patches of the two-octave noise over the threshold the coverage gives, more on the swells' crests,
      // drifting downwind; fewer in the harbour's shelter
      if(uWc.y>0.){ vec2 wd=uWc.zw, wc2=vec2(-wd.y,wd.x), pw=vec2(dot(vW.xz,wd),dot(vW.xz,wc2));   // streaked along the wind
        vec2 q=mod(vec2(pw.x*0.12,pw.y*0.3)-vec2(uTime*0.15,0.),289.); float wn=vn(q)*0.65+vn(q*2.3+5.2)*0.35+0.08*clamp(sw.x/(uHsA+0.01),-1.,1.);
        float wc=smoothstep(uWc.x,uWc.x+0.05,wn)*uWc.y*smoothstep(0.3,0.9,vSeaA)/(1.+dist/1500.); fa=max(fa,wc*0.85); }
      col=mix(col,vec3(0.92)*uAmb*1.25,fa);
      col=mix(col,uFog,fogK);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb+=refl*F*(1.-fa)*(1.-fogK);
    }` }));
  water.renderOrder = 5; scene.add(water);

  const mcam = new THREE.PerspectiveCamera(), dir = new THREE.Vector3(), lightDir = new THREE.Vector3();
  let state = null, lastEnvSun = null, lastEnvOv = 0, nightAmount = 0, timeSec = 0, reflFrame = 0, shadowClear = false; const clearCol = new THREE.Color();
  const wx = { ov: 0, rain: 0, wind: 0 };   // the weather the sky shows (setWeather)
  const api = {
    sun, water, sky, rt,
    get night() { return nightAmount; },
    get state() { return state; },
    // set the game clock: date and minutes since midnight (local time)
    setClock(y, m, d, minutes) {
      const s = islandSun(y, m, d, minutes), T0 = blend(s.elevation), T = wx.ov > 0 || wx.rain > 0 ? weatherKey(T0, wx.ov, wx.rain) : T0; state = { ...s, T };
      skyU.uSun.value.set(s.dir.x, s.dir.y, s.dir.z); skyU.uSunCol.value.set(...T.sunCol); skyU.uZen.value.set(...T.zen); skyU.uHor.value.set(...T.hor); skyU.uGlow.value.set(...T.glow); skyU.uCl.value.set(...T.cl); skyU.uCs.value.set(...T.cs);
      skyU.uNight.value = T.night; skyU.uCloud.value = T.cloud;
      waterU.uSunCol.value.set(...T.sunCol); waterU.uDeep.value.set(...T.deep); waterU.uShal.value.set(...T.shal); waterU.uFog.value.set(...T.fog); waterU.uFogD.value = T.fogD; waterU.uSpec.value = T.spec; waterU.uChop.value = T.chop * (1 + 0.07 * Math.max(0, wx.wind - 4)); waterU.uAmb.value = T.amb;
      scene.fog.color.setRGB(...T.fog); scene.fog.density = T.fogD; renderer.toneMappingExposure = T.exp;
      // below about -4 deg the light comes from the moon
      const moon = s.elevation < -4; lightDir.copy(moon ? MOON_DIR : new THREE.Vector3(s.dir.x, Math.max(s.dir.y, 0.03), s.dir.z).normalize());
      // the direct sun's colour: its transmittance at this air mass (relative to the approved midday colour), blended
      // into the keys' colour as the sun reaches the horizon (below it, the keys' light is the twilight's and the moon's)
      const pc = sunColour(s.elevation), w = Math.min(1, Math.max(0, (s.elevation + 2) / 4)), sc = T.sunCol.map((v, j) => v + (pc[j] * NOON_SUN[j] - v) * w);
      skyU.uSunCol.value.set(...sc); waterU.uSunCol.value.set(...sc); state.sunCol = sc;
      sun.color.setRGB(...sc); sun.intensity = T.sunI; hemi.intensity = 0.1 * T.night; nightAmount = T.night;
      // re-light from the sky only when the sun has moved noticeably (the PMREM bake costs a few ms)
      if (!lastEnvSun || Math.abs(lastEnvSun - s.elevation) > 1.5 || Math.abs(wx.ov - lastEnvOv) > 0.08) {
        skyU.uDisc.value = T.disc * 0.03;                                   // keep the disc out of the light probe
        if (envRT) envRT.dispose(); envRT = pmrem.fromScene(envScene, 0, 1, 10000); scene.environment = envRT.texture; lastEnvSun = s.elevation; lastEnvOv = wx.ov;
      }
      skyU.uDisc.value = T.disc; scene.environmentIntensity = T.env;
      return state;
    },
    // follow the camera focus (shadows, sea plane) and advance the animated surfaces
    update(dt, focus, camera) {
      if (shadowClear && sun.shadow.map) { shadowClear = false; const r0 = renderer.getRenderTarget(); renderer.setRenderTarget(sun.shadow.map); renderer.clear(); renderer.setRenderTarget(r0); }
      timeSec += dt; skyU.uTime.value = timeSec;
      sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(lightDir, 300);
      water.position.set(camera.position.x, 0, camera.position.z);
    },
    setShadow(px) {
      const off = !(px > 0), sh = sun.shadow;
      if (!off && px !== sh.mapSize.x) { if (sh.map) { if (sh.map.depthTexture) sh.map.depthTexture.dispose(); sh.map.dispose(); sh.map = null; } sh.mapSize.set(px, px); }
      sh.autoUpdate = !off; sh.needsUpdate = off && !sh.map; shadowClear = off;   // off before the map exists: made once, then cleared
    },
    clearReflection() { const r0 = renderer.getRenderTarget(), a = renderer.getClearAlpha(); renderer.getClearColor(clearCol); renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.setClearColor(clearCol, a); renderer.setRenderTarget(r0); },
    // lantern glints on the sea: slot i (0..15, nearest first; w = 0 ends the list), w the lantern's nadir intensity
    // times its output (cd); the colour is the lanterns' times scene units per lux
    setGlint(i, x, y, z, w) { waterU.uGlint.value[i].set(x, y, z, w); },
    setGlintColour(r, g, b) { waterU.uGlintCol.value.set(r, g, b); },
    // the weather the sky and the small waves show: overcast 0..1, rain 0..1, wind m/s (taken at the next setClock)
    setWeather(ov, rain, wind) { wx.ov = ov; wx.rain = rain; wx.wind = wind; },
    // the sea each frame: sea { hs, period, dir } (the open sea; js/sim/boat.js seaSample), t its clock (s, the rides'
    // ctx.simTime), whitecap share, the wind's direction (where it blows to, as sea.dir)
    setSea(sea, t, cover, windDir) {
      const hs = sea.hs > 0 ? sea.hs : 0, L0 = G * sea.period * sea.period / (2 * Math.PI), SW = waterU.uSw.value;
      for (let i = 0; i < 3; i++) { const s = SEA_SWELLS[i], k = 2 * Math.PI / (L0 * s[0]), d = sea.dir + s[1], ph = (s[3] - Math.sqrt(G * k) * t) % (2 * Math.PI);
        SW[i].set(k * Math.cos(d), k * Math.sin(d), ph, s[2] * hs / (4 * SEA_NORM_)); }
      waterU.uHsA.value = hs * 0.5; waterU.uSeaFar.value = Math.min(900, 4 * L0 + 60);
      const wc = waterU.uWc.value; if (cover > 0.002) wc.set(wcThreshold(cover), 1, Math.cos(windDir), Math.sin(windDir)); else wc.y = 0;
    },
    resize(bw, bh) { waterU.uRes.value.set(bw, bh); rt.setSize(Math.max(2, bw >> 1), Math.max(2, bh >> 1)); },
    // mirrored pass into the reflection target: everything on layer 0 seen from below the sea surface
    // the mirrored pass runs every other frame; in between the sea shows the previous one (its waves blur it anyway)
    renderReflection(camera, force = false) {
      reflFrame++; if (!force && (reflFrame & 1)) return;
      // the pass leaves shadows as they are, so it waits for the first main pass to create the sun's shadow map
      // (before that, shadow-receiving materials bind a placeholder and ANGLE rejects their draws)
      if (!sun.shadow.map) return;
      camera.getWorldDirection(dir); mcam.fov = camera.fov; mcam.aspect = camera.aspect; mcam.near = camera.near; mcam.far = camera.far; mcam.updateProjectionMatrix();
      mcam.position.set(camera.position.x, -camera.position.y, camera.position.z); mcam.up.set(0, 1, 0); mcam.lookAt(camera.position.x + dir.x, -camera.position.y - dir.y, camera.position.z + dir.z);
      water.visible = false; sky.position.copy(mcam.position); sky.updateMatrixWorld(); clipPlane.constant = 0.05; const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt); renderer.render(scene, mcam); renderer.setRenderTarget(null);
      water.visible = true; sky.position.copy(camera.position); sky.updateMatrixWorld(); clipPlane.constant = 1e5; renderer.shadowMap.autoUpdate = au;
    },
  };
  return api;
}
