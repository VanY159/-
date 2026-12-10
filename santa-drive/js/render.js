// Комікс-рендерер: сцена в HDR-буфер, контури з глибини, блум, півтонові крапки, лінії швидкості
import * as THREE from 'three';

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BRIGHT = `
precision highp float;
uniform sampler2D tColor; uniform vec2 uTexel; uniform float uThr;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tColor, vUv + uTexel*vec2(-0.5,-0.5)).rgb + texture2D(tColor, vUv + uTexel*vec2(0.5,-0.5)).rgb
         + texture2D(tColor, vUv + uTexel*vec2(-0.5,0.5)).rgb + texture2D(tColor, vUv + uTexel*vec2(0.5,0.5)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  float k = max(l - uThr, 0.0) / max(l, 1e-4);
  gl_FragColor = vec4(min(c * k, vec3(12.0)), 1.0);
}`;

const BLUR = `
precision highp float;
uniform sampler2D tSrc; uniform vec2 uDir;
varying vec2 vUv;
void main(){
  vec3 s = texture2D(tSrc, vUv).rgb * 0.2270270270;
  s += texture2D(tSrc, vUv + uDir*1.3846153846).rgb * 0.3162162162;
  s += texture2D(tSrc, vUv - uDir*1.3846153846).rgb * 0.3162162162;
  s += texture2D(tSrc, vUv + uDir*3.2307692308).rgb * 0.0702702703;
  s += texture2D(tSrc, vUv - uDir*3.2307692308).rgb * 0.0702702703;
  gl_FragColor = vec4(s, 1.0);
}`;

const COMP = `
precision highp float;
uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tBloomA; uniform sampler2D tBloomB;
uniform vec2 uRes; uniform float uNear; uniform float uFar; uniform float uTime;
uniform float uSpeed; uniform float uFlash; uniform vec3 uFlashColor; uniform float uLineW;
uniform float uBloom; uniform float uExposure; uniform float uHalftone; uniform float uFade; uniform float uHurt;
varying vec2 vUv;

float invDist(vec2 uv){
  float d = texture2D(tDepth, uv).x;
  float z = (uNear * uFar) / ((uFar - uNear) * d - uFar);
  return -1.0 / z;
}
vec3 aces(vec3 x){ const float a=2.51; const float b=0.03; const float c=2.43; const float d=0.59; const float e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0); }
vec3 toSRGB(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
float hash(float n){ return fract(sin(n)*43758.5453123); }

void main(){
  vec2 px = uLineW / uRes;
  float wc = invDist(vUv);
  float wl = invDist(vUv - vec2(px.x, 0.0));
  float wr = invDist(vUv + vec2(px.x, 0.0));
  float wd = invDist(vUv - vec2(0.0, px.y));
  float wu = invDist(vUv + vec2(0.0, px.y));
  float wc2 = max(wc, 1e-6);
  float lx = abs(wl + wr - 2.0*wc) / wc2;
  float ly = abs(wu + wd - 2.0*wc) / wc2;
  float lap = max(lx, ly);
  float dist = 1.0 / wc2;
  float edge = smoothstep(0.035, 0.09, lap);
  edge *= 1.0 - smoothstep(150.0, 420.0, dist);

  vec3 col = texture2D(tColor, vUv).rgb;
  vec3 bloom = texture2D(tBloomA, vUv).rgb * 0.9 + texture2D(tBloomB, vUv).rgb * 1.1;
  col += bloom * uBloom;
  col *= uExposure;
  col = aces(col);

  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 1.22);

  // півтонові крапки в тінях (друкований комікс)
  vec2 hp = gl_FragCoord.xy / (4.5 * uLineW);
  hp = mat2(0.7071, -0.7071, 0.7071, 0.7071) * hp;
  vec2 f = fract(hp) - 0.5;
  float dd = length(f);
  float tone = smoothstep(0.42, 0.06, l) * step(0.015, l);
  float dotR = tone * 0.42;
  float dotMask = 1.0 - smoothstep(dotR - 0.06, dotR + 0.06, dd);
  col *= 1.0 - dotMask * 0.32 * uHalftone;

  // контур
  col = mix(col, vec3(0.015, 0.012, 0.03), edge * 0.94);

  // лінії швидкості
  vec2 c = vUv - 0.5; c.x *= uRes.x / uRes.y;
  float rad = length(c);
  if (uSpeed > 0.01) {
    float ang = atan(c.y, c.x) / 6.2831853 + 0.5;
    float cells = 110.0;
    float cell = floor(ang * cells);
    float rnd = hash(cell * 1.37 + floor(uTime * 14.0) * 7.13);
    float within = 1.0 - abs(fract(ang * cells) - 0.5) * 2.0;
    float line = step(0.8, rnd) * smoothstep(0.28, 0.8, rad) * smoothstep(0.2, 0.9, within);
    col = mix(col, vec3(1.0), line * uSpeed * 0.6);
  }

  // віньєтка
  col *= 1.0 - 0.38 * pow(clamp(rad * 1.15, 0.0, 1.0), 2.6);
  col = mix(col, vec3(0.9, 0.05, 0.05), uHurt * smoothstep(0.3, 0.8, rad) * 0.6);
  col = mix(col, uFlashColor, uFlash);
  col = mix(col, vec3(0.0), uFade);
  gl_FragColor = vec4(toSRGB(col), 1.0);
}`;

export class ComicRenderer {
  constructor(canvas, quality) {
    this.canvas = canvas;
    this.quality = quality;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.setPixelRatio(1);
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const ho = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rtScene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    const dt = new THREE.DepthTexture(4, 4);
    dt.type = THREE.FloatType;
    dt.minFilter = dt.magFilter = THREE.NearestFilter;
    this.rtScene.depthTexture = dt;
    this.rtA = new THREE.WebGLRenderTarget(4, 4, ho);
    this.rtB = new THREE.WebGLRenderTarget(4, 4, ho);
    this.rtC = new THREE.WebGLRenderTarget(4, 4, ho);
    this.rtD = new THREE.WebGLRenderTarget(4, 4, ho);

    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.qScene = new THREE.Scene();
    this.qScene.add(this.quad);

    this.brightMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BRIGHT, depthTest: false, depthWrite: false,
      uniforms: { tColor: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: 1.0 } } });
    this.blurMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BLUR, depthTest: false, depthWrite: false,
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } } });
    this.compMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: COMP, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: this.rtScene.texture }, tDepth: { value: dt }, tBloomA: { value: this.rtA.texture }, tBloomB: { value: this.rtC.texture },
        uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.15 }, uFar: { value: 1500 }, uTime: { value: 0 },
        uSpeed: { value: 0 }, uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color(1, 1, 1) }, uLineW: { value: 1 },
        uBloom: { value: 1.0 }, uExposure: { value: 1.0 }, uHalftone: { value: 1.0 }, uFade: { value: 0 }, uHurt: { value: 0 },
      } });
    this.fx = this.compMat.uniforms;
    this.w = 0; this.h = 0;
  }

  setSize(cssW, cssH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const s = this.quality.scale;
    const w = Math.max(320, Math.round(cssW * dpr * s));
    const h = Math.max(180, Math.round(cssH * dpr * s));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.rtScene.setSize(w, h);
    const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
    const qw = Math.max(2, w >> 2), qh = Math.max(2, h >> 2);
    this.rtA.setSize(hw, hh); this.rtB.setSize(hw, hh);
    this.rtC.setSize(qw, qh); this.rtD.setSize(qw, qh);
    this.fx.uRes.value.set(w, h);
    this.fx.uLineW.value = Math.max(1, h / 820);
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.qScene, this.cam);
  }

  render(scene, camera, time) {
    const r = this.renderer;
    this.fx.uNear.value = camera.near;
    this.fx.uFar.value = camera.far;
    this.fx.uTime.value = time;
    r.setRenderTarget(this.rtScene);
    r.render(scene, camera);
    // блум
    this.brightMat.uniforms.tColor.value = this.rtScene.texture;
    this.brightMat.uniforms.uTexel.value.set(1 / this.w, 1 / this.h);
    this.pass(this.brightMat, this.rtA);
    const bu = this.blurMat.uniforms;
    bu.tSrc.value = this.rtA.texture; bu.uDir.value.set(1 / this.rtA.width, 0); this.pass(this.blurMat, this.rtB);
    bu.tSrc.value = this.rtB.texture; bu.uDir.value.set(0, 1 / this.rtA.height); this.pass(this.blurMat, this.rtA);
    bu.tSrc.value = this.rtA.texture; bu.uDir.value.set(1 / this.rtC.width, 0); this.pass(this.blurMat, this.rtD);
    bu.tSrc.value = this.rtD.texture; bu.uDir.value.set(0, 1 / this.rtC.height); this.pass(this.blurMat, this.rtC);
    bu.tSrc.value = this.rtC.texture; bu.uDir.value.set(2 / this.rtC.width, 0); this.pass(this.blurMat, this.rtD);
    bu.tSrc.value = this.rtD.texture; bu.uDir.value.set(0, 2 / this.rtC.height); this.pass(this.blurMat, this.rtC);
    this.pass(this.compMat, null);
  }
}
