// 3D-Vorschau mit three.js: Box auf der Schneidematte, Explosionsansicht, Deckel auf/zu
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createViewer(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 5, 20000);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6d7d72, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.set(-0.6, -1, 1.4);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5);
  fill.position.set(1, 0.6, 0.4);
  scene.add(fill);

  const root = new THREE.Group(); scene.add(root);
  const body = new THREE.Group(), lidPivot = new THREE.Group(), lidInner = new THREE.Group();
  lidPivot.add(lidInner); root.add(body, lidPivot);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18 }));
  root.add(shadow);

  let state = { explode: 0, open: 0, openTarget: 0, lid: 'top', size: [400, 160, 140], feet: 0, flapAngle: 1.57 };
  let items = [];
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function clear() {
    for (const g of [body, lidInner]) while (g.children.length) {
      const c = g.children.pop();
      c.traverse(o => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); });
    }
    items = [];
  }

  function set(model, refit) {
    clear();
    const { L, D, H, feetH } = model.d;
    state.size = [L, D, H]; state.lid = model.lid; state.feet = feetH; state.flapAngle = model.d.flap ? model.d.flap.open : 1.57;
    const cx = L / 2, cy = D / 2, cz = H / 2;
    const mats = new Map();
    const matFor = (color, kind) => {
      const k = color + kind;
      if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({
        color, roughness: kind === 'print' ? 0.55 : 0.8, metalness: 0,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      }));
      return mats.get(k);
    };
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x1b1f1d, transparent: true, opacity: 0.35 });
    // Drehpunkt des Deckels
    if (model.lid === 'flap') lidPivot.position.set(0, model.d.flap.axisY, model.d.flap.axisZ);
    else if (model.lid === 'top') lidPivot.position.set(0, D, H);
    else lidPivot.position.set(0, 0, 0);
    lidInner.position.set(-lidPivot.position.x, -lidPivot.position.y, -lidPivot.position.z);
    for (const p of model.parts3d) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.mesh.pos, 3));
      g.setIndex(p.mesh.idx);
      g.computeVertexNormals();
      const nonIdx = g.toNonIndexed(); nonIdx.computeVertexNormals();
      const mesh = new THREE.Mesh(nonIdx, matFor(p.color, p.kind));
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(nonIdx, 25), edgeMat);
      const grp = new THREE.Group(); grp.add(mesh, lines);
      g.computeBoundingBox();
      const c = new THREE.Vector3(); g.boundingBox.getCenter(c);
      const dir = new THREE.Vector3(c.x - cx, c.y - cy, c.z - cz);
      dir.set(dir.x / (L / 2), dir.y / (D / 2), dir.z / (H / 2));
      const ax = Math.abs(dir.x) > Math.abs(dir.y) && Math.abs(dir.x) > Math.abs(dir.z) ? 'x' : Math.abs(dir.y) > Math.abs(dir.z) ? 'y' : 'z';
      const ex = new THREE.Vector3(); ex[ax] = Math.sign(dir[ax]) || 1;
      if (p.group === 'lid' && model.lid !== 'flap') ex.set(0, 0, 1);
      if (p.kind === 'hw') ex.set(0, 0, -0.4);
      (p.group === 'lid' ? lidInner : body).add(grp);
      items.push({ grp, ex });
    }
    root.position.z = feetH;
    shadow.scale.set(L * 1.05, D * 1.08, 1);
    shadow.position.set(L / 2, D / 2, -feetH + 0.2);
    applyPose();
    if (refit) fit();
  }

  function applyPose() {
    const amt = state.explode * Math.max(...state.size) * 0.22;
    for (const it of items) it.grp.position.copy(it.ex).multiplyScalar(amt);
    const o = state.open, [L, D, H] = state.size;
    lidPivot.rotation.set(0, 0, 0);
    lidInner.position.set(-lidPivot.position.x, -lidPivot.position.y, -lidPivot.position.z);
    if (state.lid === 'flap') lidPivot.rotation.x = o * state.flapAngle;
    else if (state.lid === 'top') { lidPivot.rotation.x = -o * 1.2; lidPivot.position.z = H + o * 6; }
    else if (state.lid === 'slideF') lidInner.position.y -= o * D * 0.62;
    else lidInner.position.x += o * L * 0.62;
  }

  function fit() {
    const [L, D, H] = state.size, r = Math.hypot(L, D, H);
    controls.target.set(L / 2, D / 2, H / 2);
    const vf = (camera.fov * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * (camera.aspect || 1.4));
    const fr = r * 0.5;
    const dist = Math.max(fr / Math.sin(vf / 2), fr / Math.sin(hf / 2)) * 1.08;
    camera.position.set(L / 2 - dist * 0.55, D / 2 - dist * 0.72, H / 2 + dist * 0.5);
    camera.near = r / 50; camera.far = r * 30; camera.updateProjectionMatrix();
    controls.update();
  }

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(host);
  resize();

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (state.open !== state.openTarget) {
      const step = reduce ? 1 : dt * 2.6;
      state.open = state.open < state.openTarget ? Math.min(state.openTarget, state.open + step) : Math.max(state.openTarget, state.open - step);
      applyPose();
    }
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return {
    set,
    fit,
    setExplode(v) { state.explode = v; applyPose(); },
    setOpen(v) { state.openTarget = v ? 1 : 0; },
    snapshot: () => renderer.domElement.toDataURL('image/png'),
  };
}
