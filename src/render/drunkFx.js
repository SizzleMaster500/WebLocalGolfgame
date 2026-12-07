// drunkFx.js: the "had a few beers" screen effect, one full-screen shader pass.
// Only used while the player's buzz is over 0.5: otherwise the scene is drawn exactly as before.
// The scene is drawn into a render target, then one quad draws it to the screen with:
// a warm yellow-brown tint, a lighter warm haze at the edges (vignette), a slow sine-wave wobble,
// and at 4+ beers a faint second copy of the image drifting in and out (double vision).
import * as THREE from 'three';

const VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = `
uniform sampler2D tScene; uniform float uTime, uLevel, uWobble, uDouble; uniform vec2 uAspect;
varying vec2 vUv;
void main() {
  vec2 uv = vUv;
  float wob = uWobble * uLevel;
  uv.x += sin(uv.y * 5.0 + uTime * 1.3) * 0.0055 * wob;
  uv.y += sin(uv.x * 4.0 + uTime * 0.9) * 0.0045 * wob;
  vec3 c = texture2D(tScene, uv).rgb;
  if (uDouble > 0.0) {
    vec2 off = vec2(sin(uTime * 0.7), cos(uTime * 0.53)) * 0.009 * uDouble;
    float a = 0.32 * uDouble * (0.55 + 0.45 * sin(uTime * 0.9));
    c = mix(c, texture2D(tScene, uv + off).rgb, a);
  }
  // warm tint
  c = mix(c, c * vec3(1.06, 0.86, 0.52) + vec3(0.03, 0.018, 0.0), 0.75 * uLevel);
  c = mix(c, vec3(0.62, 0.48, 0.24), 0.1 * uLevel); // a light haze over everything
  // warm haze at the edges
  float v = smoothstep(0.3, 0.85, length((vUv - 0.5) * uAspect));
  c = mix(c, c * 0.6 + vec3(0.55, 0.42, 0.2), v * 0.55 * uLevel);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class DrunkFx {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = null;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: null }, uTime: { value: 0 }, uLevel: { value: 0 }, uWobble: { value: 1 }, uDouble: { value: 0 }, uAspect: { value: new THREE.Vector2(1, 1) } },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.qScene = new THREE.Scene(); this.qScene.add(this.quad);
    this.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  // level 0..1 (how drunk), wobble 0..1 (the option: 1 on, 0.4 subtle, 0 off), dbl 0..1 (double vision)
  render(scene, camera, time, level, wobble, dbl) {
    const r = this.renderer, size = r.getDrawingBufferSize(new THREE.Vector2());
    if (!this.target || this.target.width !== size.x || this.target.height !== size.y) {
      if (this.target) this.target.dispose();
      this.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    }
    r.setRenderTarget(this.target); r.render(scene, camera); r.setRenderTarget(null);
    const u = this.mat.uniforms;
    u.tScene.value = this.target.texture; u.uTime.value = time; u.uLevel.value = level; u.uWobble.value = wobble; u.uDouble.value = dbl;
    u.uAspect.value.set(size.x / size.y, 1);
    r.render(this.qScene, this.qCam);
  }
  dispose() { if (this.target) this.target.dispose(); this.target = null; }
}
