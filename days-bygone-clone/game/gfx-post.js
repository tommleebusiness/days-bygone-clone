// ============================================================
//  gfx-post.js — кинематографичный пост-обработки слой.
//  Даёт: UnrealBloom (огонь/криты), плёночный грейд (тёплые
//  света / холодные тени, контраст, насыщенность), виньетка,
//  зерно, FXAA (сглаживание после композера).
//  Плюс процедурные детали-текстуры (albedo + normal) — без
//  внешних файлов, APK не растёт.
// ============================================================
import * as THREE from "./vendor/three/three.module.min.js";
import { EffectComposer } from "./vendor/three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "./vendor/three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "./vendor/three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "./vendor/three/addons/postprocessing/OutputPass.js";
import { FXAAShader } from "./vendor/three/addons/shaders/FXAAShader.js";

// ---------- плёночный грейд ----------
export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVig: { value: 0.30 },
    uSat: { value: 1.08 },
    uContrast: { value: 1.07 },
    uGrain: { value: 0.022 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uLift: { value: new THREE.Vector3(0.006, 0.010, 0.020) },  // холодные тени
    uGain: { value: new THREE.Vector3(1.030, 1.000, 0.968) },   // тёплые света
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uVig, uSat, uContrast, uGrain;
    uniform vec2 uRes;
    uniform vec3 uLift, uGain;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // тёплые света / холодные тени (split toning)
      c = c * uGain + uLift * (1.0 - c);
      // контраст вокруг середины
      c = (c - 0.5) * uContrast + 0.5;
      // насыщенность
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat);
      // виньетка по краям кадра
      vec2 d = (vUv - 0.5) * vec2(max(1.0, uRes.x / max(1.0, uRes.y)), 1.0);
      float v = smoothstep(0.92, 0.34, length(d) * 1.15);
      c *= mix(1.0, v, uVig);
      // зерно (анимированное, низкой амплитуды)
      c += (hash(vUv * uRes + fract(uTime) * 97.13) - 0.5) * uGrain;
      gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
    }
  `,
};

// ---------- процедурная деталь-текстура (без внешних файлов) ----------
// Бесшовная: грубая сетка усреднения берётся по модулю, поэтому края сходятся.
function noiseField(n, cells, seed) {
  const grid = new Float32Array(cells * cells);
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const at = (gx, gy) => grid[((gy % cells) + cells) % cells * cells + (((gx % cells) + cells) % cells)];
  const out = new Float32Array(n * n);
  const sc = cells / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const fx = x * sc, fy = y * sc;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
      out[y * n + x] = (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
    }
  }
  return out;
}

/**
 * Процедурные карты для земли/камня.
 * kind: 'grass' | 'stone'
 * Возвращает { map, normalMap } с заданным повтором.
 */
export function makeDetailTextures(o = {}) {
  const n = o.size || 256;
  const kind = o.kind || 'grass';
  const rX = o.repeatX || 24, rY = o.repeatY || 24;
  const bump = o.bump == null ? 2.2 : o.bump;

  const a = noiseField(n, 8, 12345);
  const b = noiseField(n, 24, 777);
  const c = noiseField(n, 48, 4242);
  // профиль высоты/пятнистости
  const h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) {
    h[i] = a[i] * 0.5 + b[i] * 0.32 + c[i] * 0.18;
  }

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(n, n);
  const d = img.data;

  // палитры: тёмное пятно → основной тон → светлое пятно
  const base = kind === 'stone' ? [0x6f685c, 0xa89f90, 0xd2cbbb] : [0x27381a, 0x4a6630, 0x7d9647];
  const speck = kind === 'stone' ? [0x8f887a, 0x5a5347] : [0x2a3b1c, 0x8fa85c];

  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = (i / n) | 0;
    // контраст: растягиваем диапазон и сглаживаем края (без «грязного» шума)
    let t = Math.min(1, Math.max(0, (h[i] - 0.26) / 0.48));
    t = t * t * (3 - 2 * t);
    const m = t;
    // мелкий разброс пикселя (детерминированный), чтобы не было «пластика»
    const fine = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    const f = (fine - Math.floor(fine) - 0.5) * 0.045;
    let r, g, bl;
    // три опорных тона: тень → основной → свет
    const c0 = base[0], c1 = base[1], c2 = base[2];
    const r0 = (c0 >> 16) & 255, g0 = (c0 >> 8) & 255, b0 = c0 & 255;
    const r1 = (c1 >> 16) & 255, g1 = (c1 >> 8) & 255, b1 = c1 & 255;
    const r2 = (c2 >> 16) & 255, g2 = (c2 >> 8) & 255, b2 = c2 & 255;
    if (m < 0.5) {
      const k = m * 2;
      r = r0 + (r1 - r0) * k; g = g0 + (g1 - g0) * k; bl = b0 + (b1 - b0) * k;
    } else {
      const k = (m - 0.5) * 2;
      r = r1 + (r2 - r1) * k; g = g1 + (g2 - g1) * k; bl = b1 + (b2 - b1) * k;
    }
    // редкие «камешки» / травинки
    const s = c[i];
    if (s > 0.78) {
      const k = (s - 0.78) / 0.22;
      const sr = (speck[0] >> 16) & 255, sg = (speck[0] >> 8) & 255, sb = speck[0] & 255;
      r += (sr - r) * k * 0.9; g += (sg - g) * k * 0.9; bl += (sb - bl) * k * 0.9;
    }
    const p = i * 4;
    d[p] = Math.max(0, Math.min(255, r + f * 255));
    d[p + 1] = Math.max(0, Math.min(255, g + f * 255));
    d[p + 2] = Math.max(0, Math.min(255, bl + f * 255));
    d[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  // нормаль из профиля высоты (центральные разности, с обёрткой по краям)
  const nimg = ctx.createImageData(n, n);
  const nd = nimg.data;
  const H = (x, y) => h[(((y % n) + n) % n) * n + (((x % n) + n) % n)];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * bump;
      const dy = (H(x, y + 1) - H(x, y - 1)) * bump;
      let nx = -dx, ny = -dy, nz = 1;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= len; ny /= len; nz /= len;
      const p = (y * n + x) * 4;
      nd[p] = (nx * 0.5 + 0.5) * 255;
      nd[p + 1] = (ny * 0.5 + 0.5) * 255;
      nd[p + 2] = (nz * 0.5 + 0.5) * 255;
      nd[p + 3] = 255;
    }
  }
  ctx.putImageData(nimg, 0, 0);
  const nCanvas = document.createElement('canvas');
  nCanvas.width = nCanvas.height = n;
  nCanvas.getContext('2d').putImageData(nimg, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rX, rY);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = o.aniso || 4;

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(rX, rY);
  normalMap.anisotropy = o.aniso || 2;

  return { map, normalMap };
}

// ---------- мягкое радиальное свечение (без жёсткой кромки) ----------
/**
 * Круглый градиент: центр — белый с плавным затуханием к краю.
 * Нужен для «glow»-дисков: плоский CircleGeometry с opacity даёт
 * видимую режущую кромку (тёмно-красная дуга на горизонте).
 */
export function makeRadialTexture(size = 128, inner = 0.0, power = 1.7) {
  const n = Math.max(16, size | 0);
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(n, n);
  const d = img.data;
  const c = (n - 1) / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (x - c) / c, dy = (y - c) / c;
      const r = Math.min(1, Math.sqrt(dx * dx + dy * dy));
      // плавное затухание: 1 в центре → 0 на краю
      const a = Math.pow(Math.max(0, 1 - r), power);
      const p = (y * n + x) * 4;
      d[p] = 255; d[p + 1] = 255; d[p + 2] = 255;
      d[p + 3] = Math.round(255 * Math.min(1, a + inner * (1 - a)));
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// ---------- сборка пайплайна ----------
/**
 * attachPostFX(renderer, scene, cam, opts)
 *  opts.bloom   — { strength, radius, threshold }
 *  opts.grade   — частичные переопределения uniforms грейда
 *  opts.maxPixelRatio — ограничение рендер-разрешения (по умолчанию 1.5)
 * Возвращает { render(), resize(w,h), dispose(), enabled, composer, bloom, grade }
 */
export function attachPostFX(renderer, scene, cam, opts = {}) {
  const out = { enabled: false, composer: null, bloom: null, grade: null };
  if (!renderer || !scene || !cam) return out;
  // счётчики авто-качества
  let fpsAcc = 0, fpsN = 0, adapted = false, lastT = performance.now();
  try {
    const size = new THREE.Vector2();
    renderer.getSize(size);
    let pr = Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio || 1.5);
    const W = Math.max(1, size.x), H = Math.max(1, size.y);

    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(pr);
    composer.setSize(W, H);
    composer.addPass(new RenderPass(scene, cam));

    const b = opts.bloom || {};
    const bloom = new UnrealBloomPass(new THREE.Vector2(W * pr, H * pr),
      b.strength == null ? 0.46 : b.strength,
      b.radius == null ? 0.55 : b.radius,
      b.threshold == null ? 0.82 : b.threshold);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    const fxaa = new ShaderPass(FXAAShader);
    fxaa.material.uniforms['resolution'].value.set(1 / (W * pr), 1 / (H * pr));
    composer.addPass(fxaa);

    const grade = new ShaderPass(GradeShader);
    const g = opts.grade || {};
    for (const k of Object.keys(g)) {
      if (grade.material.uniforms[k]) {
        const v = grade.material.uniforms[k].value;
        if (v && v.set) v.set(g[k]); else grade.material.uniforms[k].value = g[k];
      }
    }
    grade.material.uniforms.uRes.value.set(W * pr, H * pr);
    composer.addPass(grade);

    out.composer = composer; out.bloom = bloom; out.grade = grade; out.pixelRatio = pr;
    out.enabled = true;

    out.render = () => {
      // --- авто-качество: если железо не тянет, один раз снижаем разрешение рендера
      const now = performance.now();
      const dt = now - lastT; lastT = now;
      if (dt > 0 && dt < 250) { fpsAcc += dt; fpsN++; }
      if (!adapted && fpsN >= 90) {
        const avg = fpsAcc / fpsN;
        if (avg > 1000 / 28) {
          // < 28 fps: падаем на нативное разрешение (на телефоне это ×2-3 экономии)
          pr = 1.0;
          composer.setPixelRatio(pr);
          const s2 = new THREE.Vector2(); renderer.getSize(s2);
          out.resize(s2.x, s2.y);
          out.quality = 'low';
          adapted = true;
        } else {
          out.quality = avg < 1000 / 50 ? 'high' : 'medium';
          adapted = true;
        }
        out.fps = Math.round(1000 / avg);
        fpsAcc = 0; fpsN = 0;
      }
      grade.material.uniforms.uTime.value = (performance.now() / 1000) % 1000;
      composer.render();
    };
    out.resize = (w, h) => {
      const cw = Math.max(1, w || W), ch = Math.max(1, h || H);
      composer.setSize(cw, ch);
      fxaa.material.uniforms['resolution'].value.set(1 / (cw * pr), 1 / (ch * pr));
      grade.material.uniforms.uRes.value.set(cw * pr, ch * pr);
    };
    out.dispose = () => { try { composer.dispose(); } catch (e) {} };
    return out;
  } catch (e) {
    // если композер не поднялся — мир продолжит рисоваться напрямую
    out.error = String(e && e.message || e);
    return out;
  }
}
