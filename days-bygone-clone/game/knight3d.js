// ============================================================
//  3D-ВИТРИНА РЫЦАРЯ: модель GLB CC0 с patch.gg
//  Animated knight in plate armour (anymove:knight), CC0,
//  https://patch.gg/create/toolbox/assets/anymove:knight
//  Рендерится в canvas панели экипировки поверх 2D-куклы.
//  v2: тень, золотая пыль, световое пятно, покачивание камеры.
// ============================================================

import * as THREE from "./vendor/three/three.module.min.js";
import { GLTFLoader } from "./vendor/three/GLTFLoader.js?v=1";
import { MeshoptDecoder } from "./vendor/three/MeshoptDecoder.js?v=1";

const MODEL_URL = "./assets/models/knight_preview.glb";
const BOW_URL = "./assets/models/bow_preview.glb";

export function initKnight3D(canvas, onReady) {
  if (!canvas || !window.WebGLRenderingContext) { onReady?.(false); return null; }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: false });
  } catch (e) { onReady?.(false); return null; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(canvas.clientWidth || 150, canvas.clientHeight || 240, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.45;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0d0a08, 0.055);

  // ---- окружение для металла ----
  // Стальная броня в GLB — металл (metalness≈1). Без envMap металл рисуется
  // почти чёрным: ему нечего отражать. Генерируем маленькую панораму-градиент
  // (холодный верх / тёплый горизонт / тёмный низ) и прогоняем через PMREM.
  let envRT = null;
  try {
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 32;
    const g2 = cv.getContext('2d');
    const grd = g2.createLinearGradient(0, 0, 0, 32);
    grd.addColorStop(0.0, '#4a5c88');    // холодное небо
    grd.addColorStop(0.45, '#8a7256');   // тёплый горизонт
    grd.addColorStop(0.75, '#3a2a20');   // земля
    grd.addColorStop(1.0, '#15100c');
    g2.fillStyle = grd; g2.fillRect(0, 0, 64, 32);
    // пара «окон» с тёплым светом — даёт блики на шлеме и наплечниках
    g2.fillStyle = '#ffd08a';
    g2.fillRect(10, 10, 6, 5); g2.fillRect(40, 12, 5, 4);
    const eq = new THREE.CanvasTexture(cv);
    eq.mapping = THREE.EquirectangularReflectionMapping;
    eq.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    envRT = pmrem.fromEquirectangular(eq);
    scene.environment = envRT.texture;
    eq.dispose(); pmrem.dispose();
  } catch (e) { /* без окружения — просто чуть темнее металл */ }
  const camera = new THREE.PerspectiveCamera(35, (canvas.clientWidth || 150) / (canvas.clientHeight || 240), 0.1, 100);
  camera.position.set(0, 1.05, 4.2);
  camera.lookAt(0, 0.95, 0);

  // свет: тёплый ключ + холодный контровой (средневековая витрина)
  scene.add(new THREE.HemisphereLight(0xffe2b0, 0x1a1428, 1.5));
  const key = new THREE.DirectionalLight(0xffd9a0, 2.2);
  key.position.set(3, 5, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  scene.add(key);
  // тёплый контровой свет, чтобы камень читался объёмом
  const rim = new THREE.DirectionalLight(0x88aaff, 1.9); rim.position.set(-3, 2, -3); scene.add(rim);
  // фронтальный заполняющий: без него нагрудник и ноги уходят в чёрный силуэт
  const fill = new THREE.DirectionalLight(0xa8bce8, 1.85); fill.position.set(0.2, 0.4, 4); scene.add(fill);
  // тёплый прожектор сверху-слева: «витрина на продажу» — фигура читается сразу
  const spot = new THREE.SpotLight(0xffd9a0, 1.9, 12, Math.PI / 7, 0.5, 1);
  spot.position.set(2.2, 4.2, 2.6);
  spot.target.position.set(0, 1.1, 0);
  scene.add(spot); scene.add(spot.target);

  // тёплое световое пятно-«факел» снизу (мерцает в цикле)
  const torch = new THREE.PointLight(0xffa040, 1.4, 6, 1.6);
  torch.position.set(0.6, 0.4, 1.4);
  scene.add(torch);

  // пьедестал (подгоняется под реальный размер модели после загрузки)
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1.06, 0.14, 24),
    new THREE.MeshStandardMaterial({ color: 0x3a3229, roughness: 0.9 })
  );
  pedestal.receiveShadow = true;
  scene.add(pedestal);

  // пол: принимает мягкую тень, почти невидим в тумане
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(6, 32),
    new THREE.ShadowMaterial({ opacity: 0.62 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.001;
  floor.receiveShadow = true;
  scene.add(floor);

  // золотая пыль в воздухе (мерцает, дрейфует вверх)
  const DUST = 90;
  const dustPos = new Float32Array(DUST * 3);
  const dustSeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 4.2;
    dustPos[i * 3 + 1] = Math.random() * 3.2;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 3.0;
    dustSeed[i] = Math.random() * Math.PI * 2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0xffd98a, size: 0.035, transparent: true, opacity: 0.65,
    sizeAttenuation: true, depthWrite: false,
  }));
  scene.add(dust);

  let mixer = null, clip = null, raf = 0, paused = false;
  let center = new THREE.Vector3(0, 0.2, 0), dist = 1.2;
  const clock = new THREE.Clock();
  window.__knight3dFrames = 0;      // счётчик кадров: видно, крутится цикл или стоит

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.load(MODEL_URL, (gltf) => {
    const model = gltf.scene;
    model.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
      // ассет тёмной стали, а витрина ночная: чуть поднимаем альбедо и силу
      // отражений, чтобы доспех читался, не превращаясь в силуэт
      if (o.material && o.material.color) o.material.color.multiplyScalar(1.28);
      if (o.material && o.material.envMapIntensity !== undefined) o.material.envMapIntensity = 1.35;
    });
    scene.add(model);

    // анимации из GLB (Idle / Walk / Attack / Hit ...)
    if (gltf.animations?.length) {
      mixer = new THREE.AnimationMixer(model);
      clip = gltf.animations.find(a => /idle/i.test(a.name)) || gltf.animations[0];
      mixer.clipAction(clip).play();
    }

    // прогнать анимацию на 0 кадров, чтобы скин принял рабочую позу,
    // и только потом мерить bbox — иначе считаем bind-pose и фигура парит
    mixer?.update(0);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model, true);
    // SkinnedMesh: bbox по текущей (анимированной) позе, не по bind-pose
    model.traverse((o) => {
      if (o.isSkinnedMesh) {
        o.computeBoundingBox();
        const b = o.boundingBox.clone().applyMatrix4(o.matrixWorld);
        box.union(b);
      }
    });
    const size = new THREE.Vector3(); box.getSize(size);
    const c = new THREE.Vector3(); box.getCenter(c);
    const h = Math.max(size.y, 0.2);
    center = c.clone();
    dist = h * 2.4;                       // запас по высоте — фигура в кадре целиком
    pedestal.scale.setScalar(Math.max(size.x, size.z) * 0.8);
    pedestal.scale.y = 1;
    pedestal.position.set(c.x, box.min.y - 0.04, c.z);   // стопы стоят на пьедестале
    floor.position.y = box.min.y - 0.045;

    // ---- лук в руку (Weapon bow, CC0 Kenney mini-forest) ----
    // вешаем на кость левой/правой кисти, если она есть; иначе ставим рядом
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(BOW_URL, (bg) => {
      const bow = bg.scene;
      const bbox = new THREE.Box3().setFromObject(bow);
      const bsize = new THREE.Vector3(); bbox.getSize(bsize);
      const knightH = Math.max(size.y, 0.2);
      // лук примерно по пояс-грудь герою
      const k = (knightH * 0.5) / Math.max(bsize.y, 0.01);
      bow.scale.setScalar(k);

      // Kenney-модель идёт unlit (MeshBasicMaterial): в сцене она «сияет»
      // и перетягивает внимание. Переводим в PBR — цвет тот же, но читается свет.
      bow.traverse((o) => {
        if (o.isMesh && o.material && o.material.isMeshBasicMaterial) {
          const m = o.material;
          o.material = new THREE.MeshStandardMaterial({
            color: m.color, map: m.map || null, roughness: 0.62, metalness: 0.12,
          });
          m.dispose();
        }
      });

      let hand = null;
      model.traverse((o) => {
        if (!hand && /hand.*(r|l)|.*hand$/i.test(o.name) && o.isBone) hand = o;
      });
      if (hand) {
        bow.position.set(0, 0, 0);
        bow.rotation.set(0, Math.PI / 2, 0);
        hand.add(bow);
      } else {
        // запасной вариант: лук у левого бока
        const bb2 = new THREE.Box3().setFromObject(bow);
        bow.position.set(
          c.x - size.x * 0.42,
          c.y - (bbox.min.y - bb2.min.y) * 0.1,
          c.z + size.z * 0.2,
        );
        bow.rotation.set(0, Math.PI / 2, 0.15);
        scene.add(bow);
      }
    });

    onReady?.(true);
  }, undefined, () => onReady?.(false));

  let angle = 0;
  function loop() {
    if (paused) { raf = 0; return; }
    raf = requestAnimationFrame(loop);
    window.__knight3dFrames++;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    if (mixer) mixer.update(dt);
    angle += dt * 0.25;
    // покачивание камеры (дыхание витрины) + мерцание факела
    const bob = Math.sin(t * 0.9) * 0.03;
    camera.position.set(Math.sin(angle) * dist, center.y + dist * 0.18 + bob, Math.cos(angle) * dist);
    camera.lookAt(center);
    torch.intensity = 0.95 + Math.sin(t * 7.3) * 0.14 + Math.sin(t * 11.7) * 0.10;
    // пыль дрейфует вверх и вспыхивает
    const pos = dust.geometry.attributes.position;
    for (let i = 0; i < DUST; i++) {
      let y = pos.getY(i) + dt * 0.12;
      if (y > 3.2) y = 0;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(t * 0.7 + dustSeed[i]) * dt * 0.05);
    }
    pos.needsUpdate = true;
    dust.material.opacity = 0.5 + Math.sin(t * 2.1) * 0.15;
    renderer.render(scene, camera);
  }
  loop();

  return {
    /** проиграть другой клип по имени (Attack / Hit / Walk и т.д.) */
    play(name) {
      if (!mixer) return;
      const a = mixer._actions?.[0]?._clip;
      // ищем в загруженных клипах
      const found = (mixer._root?.animations || []).find(c => c.name === name);
      if (found && found !== clip) { clip = found; mixer.clipAction(clip).reset().play(); }
      else if (a) mixer.clipAction(a).reset().play();
    },
    dispose() { cancelAnimationFrame(raf); mixer?.stopAllAction(); envRT?.dispose?.(); renderer.dispose(); },
    /** остановить цикл, когда витрину скрыли: не жжём GPU и батарею */
    pause() {
      if (paused) return;
      paused = true;
      cancelAnimationFrame(raf); raf = 0;
    },
    /** продолжить цикл при повторном показе витрины */
    resume() {
      if (!paused) return;
      paused = false;
      clock.getDelta();                 // сбросить накопленное время, чтобы не было рывка
      loop();
    },
    isPaused: () => paused,
  };
}
