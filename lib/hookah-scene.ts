import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/**
 * Escena de portada: la cachimba-diamante del logo de Shisha Lux, en 3D.
 * `setScroll(t)`: 0 = portada, 1..4 = pieza enfocada (Kaloud, cazoleta, manguera, base).
 */
export type HookahScene = {
  setScroll: (t: number) => void;
  setPointer: (x: number, y: number) => void;
  spin: (dx: number) => void;
  setRunning: (on: boolean) => void;
  skipIntro: () => void;
  resize: () => void;
  dispose: () => void;
};

type Options = { reducedMotion: boolean; intro: boolean; onReveal: () => void };

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const v2 = (x: number, y: number) => new THREE.Vector2(x, y);

const NOISE = /* glsl */ `
float hash(vec2 p){ uvec2 q=uvec2(ivec2(floor(p))+32768); uint n=(q.x*1597334677u)^(q.y*3812015801u); n=(n^(n>>15))*2246822519u; n^=n>>13; return float(n&0xffffffu)/16777215.; }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`;
const QUAD_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }`;

function lathe(points: [number, number][], segments: number) {
  return new THREE.LatheGeometry(points.map(([x, y]) => v2(x, y)), segments);
}
function faceted(points: [number, number][], segments: number) {
  const g = lathe(points, segments).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

function softTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,.42)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function studioEnvironment(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x020408);
  const strip = (color: number, power: number, w: number, h: number, pos: [number, number, number]) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })
    );
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  strip(0x9fe9ff, 6, 1.2, 12, [-7, 1, 3]);
  strip(0x2f6bff, 5, 2, 9, [7, 0, -4]);
  strip(0xffdcae, 9, 1.6, 9, [6, 2, 5]);
  strip(0xffffff, 7, 5, 1, [0, 8, 2]);
  strip(0xdff8ff, 4, 0.5, 10, [-2.5, 0, 8]);
  strip(0x0b3bd0, 2.5, 10, 2, [0, -7, 0]);
  strip(0x203040, 1.2, 9, 9, [0, 0, 11]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(s, 0.02);
  pmrem.dispose();
  return rt;
}

function letterShapes() {
  const poly = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, y]) => v2(x, y)));
  const w = 2.15, h = 2.1, k = 0.3;
  const L = poly([[0, 0], [w, 0], [w, k], [k, k], [k, h], [0, h]]);
  const U = new THREE.Shape();
  const r = 0.75;
  U.moveTo(0, h); U.lineTo(0, r); U.absarc(r, r, r, Math.PI, Math.PI * 1.5, false);
  U.lineTo(w - r, 0); U.absarc(w - r, r, r, Math.PI * 1.5, Math.PI * 2, false);
  U.lineTo(w, h); U.lineTo(w - k, h); U.lineTo(w - k, r);
  U.absarc(w - r, r, r - k, 0, -Math.PI / 2, true);
  U.lineTo(r, k); U.absarc(r, r, r - k, -Math.PI / 2, -Math.PI, true);
  U.lineTo(k, h); U.closePath();
  const d = 0.4, cx = w / 2, cy = h / 2, n = 0.2;
  const X = poly([
    [0, 0], [d, 0], [cx, cy - n], [w - d, 0], [w, 0], [cx + 0.215, cy],
    [w, h], [w - d, h], [cx, cy + n], [d, h], [0, h], [cx - 0.215, cy],
  ]);
  return { shapes: [L, U, X], w, h };
}

export function createHookahScene(canvas: HTMLCanvasElement, opts: Options): HookahScene {
  const small = window.innerWidth < 800;
  const low = small || (navigator.hardwareConcurrency ?? 8) <= 2;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: low, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  let dpr = Math.min(window.devicePixelRatio || 1, low ? 1.75 : 1.5);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const env = studioEnvironment(renderer);
  scene.environment = env.texture;

  /* ---------- humo de fondo ---------- */
  const uniforms = {
    uTime: { value: 0 }, uAspect: { value: 1 }, uMouse: { value: v2(0, 0) },
    uLight: { value: 0 }, uVeil: { value: 0 }, uWarm: { value: 0 },
  };
  const quad = new THREE.PlaneGeometry(2, 2);
  const backdrop = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    uniforms, vertexShader: QUAD_VERT, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform float uTime,uAspect,uLight,uWarm; uniform vec2 uMouse; ${NOISE}
      void main(){
        vec2 p=(vUv-.5)*vec2(uAspect,1.);
        vec2 m=uMouse*vec2(uAspect,1.)*.5; vec2 d=p-m;
        p+=d*.22*exp(-dot(d,d)*7.);
        float t=uTime*.035;
        vec2 q=vec2(fbm(p*1.7+vec2(0.,-t*2.)),fbm(p*1.7+vec2(5.2,-t)));
        float f=fbm(p*1.9+q*1.9+vec2(t,-t*2.4));
        float s=smoothstep(.36,.92,f);
        vec3 col=vec3(.004,.008,.016);
        float left=exp(-pow(length(p-vec2(-.55*uAspect*.6,.08)),2.)*3.2);
        float right=exp(-pow(length(p-vec2(.55*uAspect*.6,-.12)),2.)*3.);
        float mid=exp(-pow(length(p-vec2(0.,-.05)),2.)*4.5);
        col+=vec3(.01,.22,.36)*left*(.18+s*1.25);
        col+=vec3(.015,.075,.44)*right*(.2+s*1.35);
        col+=vec3(.02,.14,.26)*mid*(.12+s*.7);
        col+=vec3(.5,.2,.045)*uWarm*mid*(.1+s*.7);
        col*=.62*uLight*(1.-.55*smoothstep(.35,.95,length(vUv-.5)*1.35));
        col+=(hash(gl_FragCoord.xy+floor(fract(uTime)*60.)*7.)-.5)*.006;
        gl_FragColor=vec4(max(col,0.),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -10;
  scene.add(backdrop);

  const veil = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    uniforms, vertexShader: QUAD_VERT, depthTest: false, depthWrite: false, transparent: true,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform float uTime,uAspect,uVeil; ${NOISE}
      void main(){
        vec2 p=(vUv-.5)*vec2(uAspect,1.); float r=length(p);
        vec2 q=p*(1.6-uVeil*.6)+vec2(0.,-uTime*.16);
        float f=fbm(q*1.8+fbm(q*2.4+uTime*.1)*1.6);
        float a=smoothstep(.95-uVeil*.95,1.25-uVeil*.75,f+r*.12)*min(1.,uVeil*1.6);
        gl_FragColor=vec4(mix(vec3(.03,.12,.2),vec3(.34,.62,.74),f*f),a*.92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  veil.frustumCulled = false;
  veil.renderOrder = 50;
  scene.add(veil);

  /* ---------- materiales y geometrías ---------- */
  const metal = (color: number, roughness: number) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness });
  const gold = metal(0xe8aa55, 0.2);
  const steel = metal(0xcfdde6, 0.14);
  const onyx = metal(0x10161f, 0.24);
  const ceramic = new THREE.MeshPhysicalMaterial({ color: 0x05070a, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
  const heroGlass = low
    ? new THREE.MeshPhysicalMaterial({ color: 0x7fdcf2, roughness: 0.03, metalness: 0.15, transparent: true, opacity: 0.36, side: THREE.DoubleSide, envMapIntensity: 1.8, depthWrite: false })
    : new THREE.MeshPhysicalMaterial({ color: 0xe6fbff, roughness: 0.02, transmission: 1, thickness: 0.55, ior: 1.46, dispersion: 5, attenuationColor: new THREE.Color(0x8fe4fb), attenuationDistance: 5, envMapIntensity: 2.6, specularIntensity: 1 });
  const tint = (c: number) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.46, side: THREE.DoubleSide, envMapIntensity: 1.9, depthWrite: false });
  const ember = new THREE.MeshStandardMaterial({ color: 0x1a0803, emissive: 0xff5a14, emissiveIntensity: 3.2, roughness: 0.9 });
  const hoseMat = new THREE.MeshStandardMaterial({ color: 0x0b1118, roughness: 0.42, metalness: 0.35 });
  const soft = softTexture();

  const diamond: [number, number][] = [[0.001, -2.8], [1.12, -1.62], [0.66, -1.04], [0.27, -0.9]];
  const geo = {
    base: faceted(diamond, 8),
    water: faceted([[0.001, -2.66], [0.74, -1.88], [0.001, -1.88]], 8),
    collar: lathe([[0.2, -1], [0.3, -0.95], [0.34, -0.87], [0.3, -0.78], [0.18, -0.74], [0.12, -0.66]], 48),
    stem: lathe([
      [0.12, -0.7], [0.2, -0.58], [0.27, -0.46], [0.27, -0.36], [0.17, -0.24], [0.09, -0.14], [0.08, 0.05],
      [0.13, 0.12], [0.08, 0.19], [0.075, 0.4], [0.18, 0.55], [0.21, 0.66], [0.16, 0.79], [0.08, 0.9],
      [0.075, 1.05], [0.13, 1.12], [0.08, 1.19], [0.075, 1.32], [0.11, 1.42], [0.13, 1.6], [0.09, 1.68], [0.001, 1.68],
    ], 56),
    plate: lathe([[0.08, 1.33], [0.42, 1.34], [0.7, 1.41], [0.74, 1.46], [0.71, 1.46], [0.42, 1.385], [0.08, 1.38]], 72),
    bowl: lathe([[0.12, 1.6], [0.17, 1.68], [0.15, 1.78], [0.27, 1.9], [0.37, 2.04], [0.38, 2.15], [0.34, 2.15], [0.3, 2.06], [0.001, 2.0]], 56),
    kaloud: lathe([[0.001, 2.17], [0.36, 2.17], [0.41, 2.21], [0.41, 2.27], [0.36, 2.29], [0.34, 2.44], [0.31, 2.44], [0.31, 2.27], [0.001, 2.27]], 56),
    coal: new THREE.BoxGeometry(0.19, 0.15, 0.19, 1, 1, 1),
    port: new THREE.CylinderGeometry(0.05, 0.07, 0.24, 24),
    handle: lathe([[0.001, -0.1], [0.06, -0.08], [0.075, 0.1], [0.05, 0.4], [0.07, 0.55], [0.05, 0.9], [0.03, 1.15], [0.001, 1.16]], 32),
  };
  const baseEdges = new THREE.EdgesGeometry(geo.base, 12);
  const hosePath = new THREE.CatmullRomCurve3([
    [0.3, -0.42, 0], [0.75, -0.3, 0.12], [1.3, -0.75, 0.42], [1.42, -1.75, 0.7], [1.85, -2.35, 0.66], [2.45, -1.95, 0.42], [2.55, -1.15, 0.3],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const hoseGeo = new THREE.TubeGeometry(hosePath, 90, 0.062, 14);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xffc67a, transparent: true, opacity: 0.9 });

  function buildHookah(metalMat: THREE.Material, glass: THREE.Material, waterColor: number, withHose: boolean) {
    const g = new THREE.Group();
    const mk = (geometry: THREE.BufferGeometry, m: THREE.Material) => new THREE.Mesh(geometry, m);

    const base = new THREE.Group();
    const water = mk(geo.water, new THREE.MeshStandardMaterial({ color: waterColor, emissive: waterColor, emissiveIntensity: 0.55, roughness: 0.15 }));
    const shell = mk(geo.base, glass);
    shell.renderOrder = 2;
    base.add(water, shell, new THREE.LineSegments(baseEdges, edgeMat), mk(geo.collar, metalMat));

    const stem = new THREE.Group();
    const port = mk(geo.port, metalMat);
    port.position.set(0.3, -0.42, 0);
    port.rotation.z = Math.PI / 2;
    stem.add(mk(geo.stem, metalMat), mk(geo.plate, metalMat), port);

    const bowl = new THREE.Group();
    bowl.add(mk(geo.bowl, ceramic));

    const kaloud = new THREE.Group();
    kaloud.add(mk(geo.kaloud, metalMat));
    for (let i = 0; i < 3; i++) {
      const c = mk(geo.coal, ember);
      const a = (i / 3) * Math.PI * 2 + 0.4;
      c.position.set(Math.cos(a) * 0.15, 2.37, Math.sin(a) * 0.15);
      c.rotation.set(0.15 * i, a, 0.1);
      kaloud.add(c);
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0xff8a2a, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.y = 2.42;
    halo.scale.set(1.7, 1.1, 1);
    kaloud.add(halo);

    const hose = new THREE.Group();
    if (withHose) {
      const handle = mk(geo.handle, metalMat);
      handle.position.set(2.55, -1.12, 0.3);
      handle.rotation.set(0.1, 0, -0.06);
      hose.add(mk(hoseGeo, hoseMat), handle);
    }
    g.add(base, stem, bowl, kaloud, hose);
    return { group: g, base, stem, bowl, kaloud, hose, halo };
  }

  /* ---------- protagonista y compañeras ---------- */
  const hero = buildHookah(gold, heroGlass, 0x0b66b8, true);
  const heroPivot = new THREE.Group();
  heroPivot.add(hero.group);
  scene.add(heroPivot);

  const companionDefs: { mat: THREE.Material; glass: number; water: number; at: [number, number, number]; tilt: number; scale: number }[] = [
    { mat: steel, glass: 0x5a7dff, water: 0x1430d8, at: [-5.1, 0.7, -2.2], tilt: 0.3, scale: 0.82 },
    { mat: onyx, glass: 0xffb45c, water: 0xb85a10, at: [5.3, 0.9, -2.8], tilt: -0.34, scale: 0.86 },
    { mat: gold, glass: 0x6fe3f2, water: 0x0a7f98, at: [-8.4, -0.4, -8], tilt: -0.4, scale: 0.9 },
    { mat: steel, glass: 0x8ef0ff, water: 0x0b8aa8, at: [8.6, -1.2, -8.5], tilt: 0.42, scale: 0.95 },
  ];
  const companions = companionDefs.slice(0, low ? 2 : 4).map((d, i) => {
    const h = buildHookah(d.mat, tint(d.glass), d.water, false);
    h.group.scale.setScalar(d.scale);
    scene.add(h.group);
    return { ...d, group: h.group, phase: i * 1.7 };
  });

  /* ---------- letras LUX ---------- */
  const { shapes, w: lw, h: lh } = letterShapes();
  const letterMat = new THREE.MeshStandardMaterial({ color: 0xbfefff, emissive: 0x9fe6ff, emissiveIntensity: 0.62, metalness: 0.2, roughness: 0.35 });
  const letters = new THREE.Group();
  const gap = 0.55;
  const letterMeshes = shapes.map((shape, i) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 20 });
    g.translate(-lw / 2, -lh / 2, 0);
    const m = new THREE.Mesh(g, letterMat);
    m.position.x = (i - 1) * (lw + gap);
    letters.add(m);
    return m;
  });
  scene.add(letters);

  /* ---------- humo de la cazoleta y burbujas ---------- */
  const wisps = Array.from({ length: low ? 16 : 30 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0x9fdcf0, transparent: true, opacity: 0, depthWrite: false }));
    s.renderOrder = 5;
    scene.add(s);
    return { s, seed: i * 12.9898, life: i / (low ? 16 : 30) };
  });
  const bubbleCount = 26;
  const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9fe6ff, emissiveIntensity: 0.9, roughness: 0.1 }), bubbleCount);
  hero.base.add(bubbles);
  const dummy = new THREE.Object3D();

  const emberLight = new THREE.PointLight(0xff6a20, 0, 7, 1.8);
  scene.add(emberLight);
  const key = new THREE.DirectionalLight(0xcdf4ff, 0);
  key.position.set(-4, 5, 6);
  scene.add(key);

  /* ---------- postproceso ---------- */
  let composer: EffectComposer | null = null;
  if (!low) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(v2(4, 4), 0.42, 0.7, 0.82));
    composer.addPass(new OutputPass());
  }

  /* ---------- estado ---------- */
  let scroll = 0, targetScroll = 0, spin = 0, spinVel = 0;
  const pointer = v2(0, 0), pointerNow = v2(0, 0);
  let introT = opts.intro && !opts.reducedMotion ? 0 : 1;
  let revealed = false, running = true, raf = 0, last = 0, time = 0, disposed = false;
  let width = 1, height = 1, portrait = false;

  const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3();
  const kfPos = new THREE.Vector3(), kfTarget = new THREE.Vector3();
  // y del punto enfocado y distancia para: portada, Kaloud, cazoleta, manguera, base
  const focus = [
    { y: -0.12, d: 13.2 }, { y: 4.15, d: 6.6 }, { y: 2.95, d: 6.6 }, { y: -1.1, d: 9.5 }, { y: -3.2, d: 8 },
  ];

  function resize() {
    const r = canvas.parentElement!.getBoundingClientRect();
    width = Math.max(1, r.width); height = Math.max(1, r.height);
    portrait = width / height < 0.9;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    composer?.setPixelRatio(dpr);
    composer?.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    uniforms.uAspect.value = camera.aspect;
    if (!running || opts.reducedMotion) draw(0);
  }

  function draw(dt: number) {
    time += dt;
    const damp = (k: number) => (opts.reducedMotion ? 1 : 1 - Math.exp(-k * dt));
    scroll = lerp(scroll, targetScroll, damp(7));
    pointerNow.lerp(pointer, damp(3.5));
    spinVel *= Math.exp(-2.2 * dt);
    spin += spinVel * dt;
    if (introT < 1) introT = Math.min(1, introT + dt / 3.6);
    if (!revealed && introT > 0.56) { revealed = true; opts.onReveal(); }

    const intro = introT;
    const light = smooth(intro, 0.3, 0.85);
    const pull = 1 - Math.pow(1 - smooth(intro, 0.26, 1), 2.4);
    uniforms.uTime.value = time;
    uniforms.uLight.value = light;
    uniforms.uVeil.value = smooth(intro, 0.14, 0.34) * (1 - smooth(intro, 0.4, 0.92));
    uniforms.uMouse.value.copy(pointerNow);
    veil.visible = uniforms.uVeil.value > 0.001;

    /* desplazamiento → fotograma clave */
    const last4 = focus.length - 1;
    const st = clamp(scroll, 0, last4);
    const i0 = Math.min(Math.floor(st), last4 - 1);
    const f = smooth(st - i0, 0.12, 0.88);
    const a = focus[i0], b = focus[i0 + 1];
    const away = smooth(scroll, 0.05, 0.9);
    const explode = away;
    uniforms.uWarm.value = 0.22 * light + away * (1 - smooth(scroll, 2, 3)) * 0.65;

    const fit = portrait ? 1.18 : 1;
    const heroDist = (d: number, i: number) => (i === 0 ? d * (portrait ? 1.27 : 1) : i === 3 && portrait ? d * 1.5 : d * fit);
    const y = lerp(a.y, b.y, f), dist = lerp(heroDist(a.d, i0), heroDist(b.d, i0 + 1), f);
    const side = portrait ? 1.4 * smooth(scroll, 2.2, 3) * (1 - smooth(scroll, 3, 3.8)) : -dist * (0.13 - 0.075 * smooth(scroll, 2.2, 3) * (1 - smooth(scroll, 3, 3.8))) * away * Math.min(camera.aspect / 1.5, 1.15);
    const lift = portrait ? lerp(-0.95, -dist * 0.12, away) : 0;
    kfTarget.set(side, y + lift, 0);
    kfPos.set(side, y + lift + 0.25, dist);
    camPos.set(0.25, 2.75, 2.1).lerp(kfPos, pull);
    camTarget.set(0, 2.36, 0).lerp(kfTarget, pull);
    camPos.x += pointerNow.x * 0.75 * pull;
    camPos.y += pointerNow.y * 0.4 * pull;
    camera.position.copy(camPos);
    camera.lookAt(camTarget);

    /* protagonista */
    const bob = Math.sin(time * 0.75) * 0.07 * pull;
    heroPivot.position.y = bob;
    heroPivot.rotation.y = -0.25 + Math.sin(time * 0.22) * 0.22 + spin + scroll * (Math.PI * 2 / 3) + pointerNow.x * 0.18;
    heroPivot.rotation.z = Math.sin(time * 0.5) * 0.018;
    hero.kaloud.position.y = explode * 1.75;
    hero.bowl.position.y = explode * 0.95;
    hero.base.position.y = -explode * 1.25;
    hero.hose.position.set(explode * 0.35, -explode * 0.15 + smooth(scroll, 3.1, 4) * 3.5, explode * 0.35);
    hero.kaloud.rotation.y = explode * 1.2;
    hero.base.rotation.y = -explode * 0.9;

    const flick = 0.86 + 0.14 * Math.sin(time * 7.3) * Math.sin(time * 3.1);
    const emberIn = smooth(intro, 0, 0.2);
    ember.emissiveIntensity = 3.4 * flick * emberIn;
    hero.halo.material.opacity = (0.2 + (1 - pull) * 0.3) * flick * emberIn;
    emberLight.position.set(0, 2.75 + hero.kaloud.position.y + bob, 0.5);
    emberLight.intensity = 6 * flick * emberIn;
    key.intensity = 1.1 * light;
    scene.environmentIntensity = 0.04 + light * 1.05;
    edgeMat.opacity = 0.15 + light * 0.75;

    /* compañeras */
    companions.forEach((c, i) => {
      const dir = Math.sign(c.at[0]);
      const px = portrait ? c.at[0] * (i < 2 ? 0.47 : 0.6) : c.at[0] * clamp(camera.aspect / 1.55, 0.72, 1.25);
      const py = portrait ? c.at[1] + (i === 0 ? 2.5 : -1.2) : c.at[1];
      const depth = c.at[2] - (portrait ? 3.5 : 0);
      c.group.position.set(
        px + dir * (away * 7 + (1 - pull) * 3) - pointerNow.x * (0.2 - depth * 0.05),
        py + Math.sin(time * 0.6 + c.phase) * 0.22 + away * (i % 2 ? 3 : -3),
        depth
      );
      c.group.rotation.set(Math.sin(time * 0.35 + c.phase) * 0.1, time * 0.16 * (i % 2 ? -1 : 1) + c.phase, c.tilt + Math.sin(time * 0.45 + c.phase) * 0.07);
      c.group.visible = away < 0.98 && light > 0.01;
    });

    /* letras */
    const visW = 2 * Math.tan((camera.fov * Math.PI) / 360) * (kfPos.z + 1.3) * camera.aspect;
    const ls = Math.min(1.12, (visW * 0.9) / (3 * lw + 2 * gap));
    letters.scale.set(ls, portrait ? ls * 1.45 : ls, 1);
    letters.position.set(0, 0.24 - (1 - light) * 0.5, -1.3 - away * 2);
    letterMeshes[0].position.x = -(lw + gap) - away * 7;
    letterMeshes[2].position.x = lw + gap + away * 7;
    letterMeshes[1].position.y = away * 6;
    letterMat.emissiveIntensity = 0.62 * light * (intro < 0.8 ? 0.65 + 0.35 * Math.sign(Math.sin(time * 34)) : 1);
    letters.visible = away < 0.98 && light > 0.02;

    /* humo */
    wisps.forEach((o) => {
      o.life += dt * 0.13;
      if (o.life > 1) o.life -= 1;
      const l = o.life;
      const sway = Math.sin(l * 5 + o.seed) * 0.42 * l + pointerNow.x * l * 0.6;
      o.s.position.set(sway, 2.5 + hero.kaloud.position.y + bob + l * 2.6, Math.cos(l * 4 + o.seed) * 0.3 * l + 0.1);
      o.s.scale.setScalar(0.22 + l * 1.7);
      o.s.material.opacity = Math.sin(Math.min(l * 1.15, 1) * Math.PI) * 0.1 * (0.25 + 0.75 * light);
    });
    for (let i = 0; i < bubbleCount; i++) {
      const l = (time * (0.16 + (i % 5) * 0.03) + i * 0.137) % 1;
      const r = 0.1 + (i % 7) * 0.075 * l;
      const an = i * 2.4 + l * 2;
      dummy.position.set(Math.cos(an) * r, lerp(-2.45, -1.3, l), Math.sin(an) * r);
      dummy.scale.setScalar((0.4 + (i % 4) * 0.3) * Math.sin(l * Math.PI));
      dummy.updateMatrix();
      bubbles.setMatrixAt(i, dummy.matrix);
    }
    bubbles.instanceMatrix.needsUpdate = true;

    if (composer) composer.render(); else renderer.render(scene, camera);
  }

  /* baja la resolución si el equipo no llega a ~40 fps */
  let slow = 0;
  function loop(now: number) {
    if (!running || disposed) return;
    raf = requestAnimationFrame(loop);
    const raw = (now - last) / 1000;
    last = now;
    draw(Math.min(raw, 0.05));
    if (raw > 0.026 && raw < 0.4) slow++; else slow = Math.max(0, slow - 1);
    if (slow > 50 && dpr > 0.8) { slow = 0; dpr = Math.max(0.75, dpr * 0.8); resize(); }
  }

  resize();
  if (opts.reducedMotion) draw(0);
  else { last = performance.now(); raf = requestAnimationFrame(loop); }

  return {
    setScroll(t) { targetScroll = t; if (opts.reducedMotion) draw(0); },
    setPointer(x, yy) { pointer.set(x, yy); },
    spin(dx) { spinVel = clamp(spinVel + dx * 0.045, -7, 7); },
    skipIntro() { if (introT < 0.6) introT = 0.6; },
    setRunning(on) {
      if (on === running) return;
      running = on;
      cancelAnimationFrame(raf);
      if (on && !opts.reducedMotion) { last = performance.now(); raf = requestAnimationFrame(loop); }
    },
    resize,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      soft.dispose();
      env.dispose();
      composer?.dispose();
      renderer.dispose();
    },
  };
}
