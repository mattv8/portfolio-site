import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { EngineeringProject } from '@/types/project';

type Model = NonNullable<EngineeringProject['models']>[number];
export type ModelControls = {
  rotate: (x: number, y: number) => void;
  zoom: (factor: number) => void;
  reset: () => void;
  separate: (value: number) => void;
};

type SceneOptions = {
  canvas: HTMLCanvasElement;
  model: Model;
  onReady: (controls: ModelControls, multipart: boolean) => void;
  onError: () => void;
};

export function createModelScene({ canvas, model, onReady, onError }: SceneOptions): () => void {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    onError();
    return () => {};
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6d7775, 2));
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(4, 6, 5);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10000);
  const center = new THREE.Vector3();
  let azimuth = Math.PI / 4;
  let elevation = 0.35;
  let distance = 1;
  let fitDistance = 1;
  let radius = 1;
  let loaded = false;
  let disposed = false;
  let root: THREE.Object3D | undefined;

  function render() {
    camera.position.set(
      center.x + distance * Math.cos(elevation) * Math.sin(azimuth),
      center.y + distance * Math.sin(elevation),
      center.z + distance * Math.cos(elevation) * Math.cos(azimuth),
    );
    camera.lookAt(center);
    camera.near = Math.max(fitDistance / 1000, 0.0001);
    camera.far = fitDistance * 100;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  function resize() {
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const verticalAngle = THREE.MathUtils.degToRad(camera.fov / 2);
    const angle = Math.min(verticalAngle, Math.atan(Math.tan(verticalAngle) * camera.aspect));
    const previousFit = fitDistance;
    fitDistance = radius / Math.sin(angle) * 1.1;
    distance = loaded ? distance * fitDistance / previousFit : fitDistance;
    render();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  new GLTFLoader().load(model.src, (gltf) => {
    root = gltf.scene;
    if (disposed) { disposeModel(root); return; }
    scene.add(root);
    const bounds = new THREE.Box3().setFromObject(root);
    const size = bounds.getSize(new THREE.Vector3());
    const extent = Math.max(size.x, size.y, size.z);
    const assembly = root.children.length === 1 && root.children[0].children.length ? root.children[0] : root;
    const top = assembly.children.find((child) => child.name === 'Top');
    const bottom = assembly.children.find((child) => child.name === 'Bottom');
    const multipart = !!(model.explode && top && bottom);
    if (model.explode && !multipart && process.env.NODE_ENV === 'development') console.warn(`Missing Top or Bottom in ${model.src}`);
    const topY = top?.position.y ?? 0;
    const bottomY = bottom?.position.y ?? 0;
    function separate(value: number) {
      if (multipart && top && bottom) {
        top.position.y = topY + extent * 0.25 * value / 100;
        bottom.position.y = bottomY - extent * 0.25 * value / 100;
      }
    }
    if (multipart) {
      separate(100);
      root.updateMatrixWorld(true);
      bounds.union(new THREE.Box3().setFromObject(root));
      separate(0);
      root.updateMatrixWorld(true);
    }
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    center.copy(sphere.center);
    radius = Math.max(sphere.radius, 0.01);
    resize();
    loaded = true;
    const controls: ModelControls = {
      rotate(x, y) { azimuth += x; elevation = THREE.MathUtils.clamp(elevation + y, -1.45, 1.45); render(); },
      zoom(factor) { distance = THREE.MathUtils.clamp(distance * factor, fitDistance * 0.5, fitDistance * 3); render(); },
      reset() { azimuth = Math.PI / 4; elevation = 0.35; distance = fitDistance; separate(0); render(); },
      separate(value) { separate(value); render(); },
    };
    onReady(controls, multipart);
  }, undefined, () => { if (!disposed) onError(); });

  return () => {
    disposed = true;
    observer.disconnect();
    if (root) disposeModel(root);
    renderer.dispose();
  };
}

function disposeModel(root: THREE.Object3D) {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => {
      Object.values(material).forEach((value) => { if (value instanceof THREE.Texture) value.dispose(); });
      material.dispose();
    });
  });
}
