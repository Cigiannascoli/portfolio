// Interactive 3D views for the models in the Design section.
// Each tile is a still render until a visitor asks for the model (site.js decides when and then calls mountModel).
// To keep the page smooth:
//   - nothing here runs until that first request, including the 3D library itself;
//   - a view is drawn only when it changes (while it is being turned and for a moment after), never on a loop;
//   - at most two models are kept live; opening a third hands the oldest one back to its still image.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const FOV = 30;
const MAX_LIVE = 2;
const live = [];
const loader = new GLTFLoader();

export async function mountModel(fig) {
  const stage = fig.querySelector('.model-stage');
  const caption = fig.querySelector('figcaption')?.textContent.trim() || '3D model';
  const [az = 0.5, el = 0.3] = (fig.dataset.view || '').split(',').map(Number);

  const gltf = await loader.loadAsync(fig.dataset.model);
  await new Promise((r) => requestAnimationFrame(r));   // let the page breathe between the download and the first draw

  const canvas = document.createElement('canvas');
  canvas.className = 'model-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', caption + '. Interactive 3D view: drag, or use the arrow keys, to rotate.');
  stage.append(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;     // the light and the model never move, so the shadow is drawn once
  renderer.toneMapping = THREE.LinearToneMapping;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  pmrem.dispose();

  const model = gltf.scene;
  model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(model);

  // Measure what arrived, so the framing does not depend on how a file was exported.
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.length() / 2, 0.001);
  const target = center.clone();
  if (fig.dataset.target) {
    const [tx, ty, tz] = fig.dataset.target.split(',').map(Number);   // 0..1 across the model's own box
    target.set(box.min.x + size.x * tx, box.min.y + size.y * ty, box.min.z + size.z * tz);
  }
  const zoom = Number(fig.dataset.closeup || 1);   // above 1 moves the camera in, for a detail view

  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(center.x - radius * 1.6, box.max.y + radius * 2.4, center.z + radius * 2.0);
  key.target.position.copy(center);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -radius * 1.6, right: radius * 1.6, top: radius * 1.6, bottom: -radius * 1.6, near: 0.01, far: radius * 8 });
  key.shadow.bias = -0.0008;
  scene.add(key, key.target, new THREE.HemisphereLight(0xffffff, 0xd8cfc2, 0.55));

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(radius * 12, radius * 12), new THREE.ShadowMaterial({ color: '#3a2a1a', opacity: 0.22 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = box.min.y - 0.0005;
  ground.receiveShadow = true;
  scene.add(ground);

  const camera = new THREE.PerspectiveCamera(FOV, 1, radius / 50, radius * 40);
  const dist = (radius / Math.sin(THREE.MathUtils.degToRad(FOV / 2))) * 1.02 / zoom;
  camera.position.set(target.x + dist * Math.cos(el) * Math.sin(az), target.y + dist * Math.sin(el), target.z + dist * Math.cos(el) * Math.cos(az));

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(target);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.8;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;     // never look up from under the floor
  canvas.style.touchAction = 'pan-y';              // a vertical swipe still scrolls the page; a sideways drag turns the model

  // Draw on demand: frames are produced only while something is changing.
  let until = 0, running = false, alive = true, spin = 0;
  const draw = () => { controls.update(); renderer.render(scene, camera); };
  function loop(now) {
    if (!alive) return;
    if (spin > 0) {   // one slow quarter turn on arrival, to show that the model can be turned
      const step = Math.min(spin, 0.012);
      const off = camera.position.clone().sub(controls.target);
      const sph = new THREE.Spherical().setFromVector3(off);
      sph.theta += step; spin -= step;
      camera.position.copy(controls.target).add(off.setFromSpherical(sph));
      until = now + 400;
    }
    draw();
    if (now < until) requestAnimationFrame(loop); else running = false;
  }
  const wake = (ms = 900) => { until = performance.now() + ms; if (!running && alive) { running = true; requestAnimationFrame(loop); } };
  controls.addEventListener('start', () => { spin = 0; fig.classList.add('is-touched'); wake(); });
  controls.addEventListener('change', () => wake());
  canvas.addEventListener('keydown', (e) => {
    const step = 0.16;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!moves) return;
    e.preventDefault();
    spin = 0;
    const off = camera.position.clone().sub(controls.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    sph.theta += moves[0];
    sph.phi = Math.min(controls.maxPolarAngle, Math.max(0.15, sph.phi + moves[1]));
    camera.position.copy(controls.target).add(off.setFromSpherical(sph));
    wake();
  });

  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wake(100);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(stage);
  resize();

  renderer.shadowMap.needsUpdate = true;
  draw();
  fig.classList.add('is-live');
  spin = 0.8;
  wake(1500);

  // Hand the oldest model back to its still image when too many are live.
  const release = () => {
    alive = false;
    ro.disconnect();
    controls.dispose();
    scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) { for (const v of Object.values(m)) if (v && v.isTexture) v.dispose(); m.dispose(); } } });
    scene.environment?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    fig.classList.remove('is-live', 'is-touched');
    delete fig.dataset.state;
    const go = fig.querySelector('.model-go');
    if (go) go.textContent = 'View in 3D';
  };
  live.push(release);
  while (live.length > MAX_LIVE) live.shift()();
}
