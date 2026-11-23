import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
const canvas = document.getElementById('stage');
const box = canvas.parentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { renderer = null; }
if (renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0.2, 9.5);

  // The Gild mark as a tube: same path as the logo (SVG units -> world units).
  const S = 1 / 18, P = (x, y) => new THREE.Vector3((x - 52) * S, -(y - 52) * S, 0);
  const pts = [];
  const line = (x0, y0, x1, y1, n) => { for (let i = 0; i < n; i++) { const t = i / n; pts.push(P(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)); } };
  line(78, 22, 48, 22, 14);
  for (let i = 0; i < 48; i++) { const a = -Math.PI / 2 - Math.PI * (i / 48); pts.push(P(48 + 27 * Math.cos(a), 49 + 27 * Math.sin(a))); }
  line(48, 76, 56, 76, 4);
  line(56, 76, 66, 84, 5);
  line(66, 84, 86, 52, 14);
  pts.push(P(86, 52));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const R = 5.5 * S;
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xD9AE55, metalness: 1, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const mark = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 400, R, 48, false), gold);
  const capG = new THREE.SphereGeometry(R, 48, 32);
  const c1 = new THREE.Mesh(capG, gold); c1.position.copy(curve.getPoint(0));
  const c2 = new THREE.Mesh(capG, gold); c2.position.copy(curve.getPoint(1));
  [tube, c1, c2].forEach(m => { m.castShadow = true; mark.add(m); });
  scene.add(mark);

  // Gold coins orbiting the mark.
  const coinG = new THREE.CylinderGeometry(0.32, 0.32, 0.06, 64);
  const coinM = new THREE.MeshPhysicalMaterial({ color: 0xD4A84E, metalness: 1, roughness: 0.38, clearcoat: 0.3, envMapIntensity: 0.75 });
  const coins = [0, 1, 2].map(i => { const c = new THREE.Mesh(coinG, coinM); c.castShadow = true; scene.add(c); return { c, phase: i * (Math.PI * 2 / 3), r: 2.7 + i * 0.25, h: (i - 1) * 0.6 }; });

  // Soft contact shadow and key light.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.12 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -2.3; floor.receiveShadow = true; scene.add(floor);
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(3, 6, 4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 8; Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
  scene.add(key, new THREE.AmbientLight(0xffffff, 0.25));

  const size = () => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.position.z = w < 480 ? 14 : 11.5; camera.updateProjectionMatrix(); };
  new ResizeObserver(size).observe(box); size();
  let mx = 0, my = 0, tx = 0, ty = 0;
  box.addEventListener('pointermove', e => { const r = box.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width - 0.5) * 2; ty = ((e.clientY - r.top) / r.height - 0.5) * 2; });
  box.addEventListener('pointerleave', () => { tx = 0; ty = 0; });
  let visible = true;
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; }).observe(box);
  const clock = new THREE.Clock();
  const frame = () => {
    const t = still ? 0 : clock.getElapsedTime();
    mx += (tx - mx) * 0.05; my += (ty - my) * 0.05;
    mark.rotation.y = Math.sin(t * 0.5) * 0.45 + mx * 0.35;
    mark.rotation.x = Math.sin(t * 0.35) * 0.08 + my * 0.2;
    mark.position.y = Math.sin(t * 0.9) * 0.08 + 0.15;
    coins.forEach(({ c, phase, r, h }) => { const a = t * 0.45 + phase; c.position.set(Math.cos(a) * r, h + Math.sin(t * 1.2 + phase) * 0.12, Math.sin(a) * r * 0.55); c.rotation.set(Math.PI / 2 - 0.35, 0, a * 2); });
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(() => { if (visible) frame(); });
  requestAnimationFrame(() => { canvas.style.opacity = '1'; document.getElementById('stage-fallback').style.display = 'none'; });
}
