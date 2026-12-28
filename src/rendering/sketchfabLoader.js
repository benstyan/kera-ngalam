import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

function normalizeModel(root, spec) {
  root.rotation.y = spec.rotY || 0;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  let scale = 1;
  if (spec.targetHeight && size.y > 0.001) scale = spec.targetHeight / size.y;
  else if (spec.targetLength && Math.max(size.x, size.z) > 0.001) scale = spec.targetLength / Math.max(size.x, size.z);
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(root);
  root.position.y -= scaledBox.min.y;
  root.traverse((obj) => {
    if (obj.isMesh) { obj.castShadow = true; obj.receiveShadow = true; }
  });
  return root;
}

export async function loadSketchfabCatalog(basePath = './assets/sketchfab/') {
  const loaded = new Map();
  try {
    const res = await fetch(`${basePath}manifest.json`);
    if (!res.ok) return loaded;
    const manifest = await res.json();
    await Promise.all((manifest.models || []).map(async (spec) => {
      try {
        const modelUrl = spec.url || `${basePath}${spec.file}`;
        const probe = await fetch(modelUrl, { method: 'HEAD' });
        if (!probe.ok) return;
        const gltf = await loader.loadAsync(modelUrl);
        loaded.set(spec.id, { model: normalizeModel(gltf.scene, spec), spec });
      } catch (_) {}
    }));
  } catch (_) {}
  return loaded;
}
