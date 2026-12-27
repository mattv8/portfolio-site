import { fireEvent, render, screen } from '@testing-library/react';
import ModelViewer from '@/components/engineering/ModelViewer';
import { createModelScene } from '@/components/engineering/modelScene';

jest.mock('three', () => {
  class Vector3 { x = 0; y = 0; z = 0; set(x: number, y: number, z: number) { Object.assign(this, { x, y, z }); return this; } copy(vector: Vector3) { return this.set(vector.x, vector.y, vector.z); } }
  class Group { children: Group[] = []; name = ''; position = new Vector3(); add(child: Group) { this.children.push(child); } updateMatrixWorld() {} traverse(callback: (child: Group) => void) { callback(this); this.children.forEach((child) => child.traverse(callback)); } }
  class Mesh extends Group { geometry = { dispose() {} }; material = { dispose() {} }; }
  return {
    Vector3, Group, Mesh, Texture: class {}, BoxGeometry: class {}, MeshBasicMaterial: class {},
    Sphere: class { center = new Vector3(); radius = 2; },
    Box3: class { setFromObject() { return this; } getSize(vector: Vector3) { return vector.set(2, 2, 2); } union() { return this; } getBoundingSphere(sphere: { center: Vector3; radius: number }) { return sphere; } },
    Scene: Group, HemisphereLight: Group, DirectionalLight: Group,
    PerspectiveCamera: class { position = new Vector3(); fov = 35; aspect = 1; near = 0; far = 0; lookAt() {} updateProjectionMatrix() {} },
    MathUtils: { degToRad: (value: number) => value * Math.PI / 180, clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
    WebGLRenderer: jest.fn().mockImplementation(() => ({ setPixelRatio: jest.fn(), setSize: jest.fn(), render: jest.fn(), dispose: jest.fn() })),
  };
});
jest.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  scenes: [],
  pending: null,
  GLTFLoader: class {
    load(src: string, onLoad: (value: unknown) => void, _progress?: unknown, onError?: () => void) {
      if (src === '/broken.glb') { onError?.(); return; }
      if (src === '/pending.glb') {
        jest.requireMock('three/examples/jsm/loaders/GLTFLoader.js').pending = onLoad;
        return;
      }
      const THREE = jest.requireMock('three');
      const scene = new THREE.Group();
      for (const name of ['Top', 'Bottom']) {
        const mesh = new THREE.Mesh();
        mesh.name = name;
        scene.add(mesh);
      }
      jest.requireMock('three/examples/jsm/loaders/GLTFLoader.js').scenes.push(scene);
      onLoad({ scene });
    }
  },
}));

let resizeCallback: ResizeObserverCallback;
beforeAll(() => {
  global.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) { resizeCallback = callback; }
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const models = [{ label: 'Assembly', src: '/assembly.glb', explode: true }, { label: 'Other', src: '/other.glb', explode: true }];

test('separation resets when reset or another variant is selected', () => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const scenes = jest.requireMock('three/examples/jsm/loaders/GLTFLoader.js').scenes;
  const scene = scenes[scenes.length - 1];
  const slider = screen.getByRole('slider', { name: /separate parts/i });
  fireEvent.change(slider, { target: { value: '50' } });
  expect(slider).toHaveAttribute('aria-valuetext', '50% separated');
  expect(scene.children[0].position.y).toBe(0.25);
  expect(scene.children[1].position.y).toBe(-0.25);
  fireEvent.click(screen.getByRole('button', { name: 'Reset view' }));
  expect(slider).toHaveValue('0');
  expect(scene.children[0].position.y).toBe(0);
  expect(scene.children[1].position.y).toBe(0);
  fireEvent.change(slider, { target: { value: '100' } });
  expect(slider).toHaveAttribute('aria-valuetext', 'Fully separated');
  fireEvent.click(screen.getByRole('button', { name: 'Other' }));
  expect(screen.getByRole('slider', { name: /separate parts/i })).toHaveValue('0');
});

test('provides zoom buttons for touch and keyboard users', () => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const renderCount = renderer.render.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
  expect(renderer.render).toHaveBeenCalledTimes(renderCount + 2);
});

test('ordinary wheel scrolls through the canvas even when focused', () => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const canvas = screen.getByRole('application');
  canvas.focus();
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const renderCount = renderer.render.mock.calls.length;
  const wheel = new WheelEvent('wheel', { deltaY: 20, bubbles: true, cancelable: true });
  canvas.dispatchEvent(wheel);
  expect(wheel.defaultPrevented).toBe(false);
  expect(renderer.render).toHaveBeenCalledTimes(renderCount);
});

test.each([{ ctrlKey: true }, { metaKey: true }])('modified wheel zooms without resizing the renderer: %o', (modifier) => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const resizeCount = renderer.setSize.mock.calls.length;
  const renderCount = renderer.render.mock.calls.length;
  const wheel = new WheelEvent('wheel', { deltaY: 20, bubbles: true, cancelable: true, ...modifier });
  screen.getByRole('application').dispatchEvent(wheel);
  expect(wheel.defaultPrevented).toBe(true);
  expect(renderer.render).toHaveBeenCalledTimes(renderCount + 1);
  expect(renderer.setSize).toHaveBeenCalledTimes(resizeCount);
});

test('small trackpad deltas zoom less than a full wheel step', () => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const camera = renderer.render.mock.calls.at(-1)[1];
  const canvas = screen.getByRole('application');
  const start = camera.position.z;
  fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 1 });
  const small = camera.position.z - start;
  fireEvent.click(screen.getByRole('button', { name: 'Reset view' }));
  fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 100 });
  expect(small).toBeGreaterThan(0);
  expect(camera.position.z - start).toBeGreaterThan(small);
});

test('captures mouse drag so the model follows the pointer beyond the canvas edge', () => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const canvas = screen.getByRole('application');
  const capture = jest.fn();
  canvas.setPointerCapture = capture;
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const down = new MouseEvent('pointerdown', { bubbles: true, clientX: 10 });
  Object.defineProperties(down, { pointerId: { value: 4 }, pointerType: { value: 'mouse' } });
  fireEvent(canvas, down);
  expect(capture).toHaveBeenCalledWith(4);
  fireEvent.pointerLeave(canvas);
  const camera = renderer.render.mock.calls.at(-1)[1];
  const initialX = camera.position.x;
  const move = new MouseEvent('pointermove', { bubbles: true, clientX: 30 });
  Object.defineProperties(move, { pointerId: { value: 4 }, pointerType: { value: 'mouse' } });
  fireEvent(canvas, move);
  expect(camera.position.x).toBeLessThan(initialX);
});

test('does not move focus back to the canvas when changing variants', () => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad onShowPhotos={() => {}} />);
  const variant = screen.getByRole('button', { name: 'Other' });
  variant.focus();
  fireEvent.click(variant);
  expect(variant).toHaveFocus();
});

test('ArrowRight is consumed while loading and rotates the camera when ready', () => {
  const pending = render(<ModelViewer projectTitle="Example" models={[{ label: 'Pending', src: '/pending.glb' }]} focusOnLoad={false} onShowPhotos={() => {}} />);
  const pendingRenderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const pendingEvent = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  const parentKeyDown = jest.fn();
  document.addEventListener('keydown', parentKeyDown);
  screen.getByRole('application').dispatchEvent(pendingEvent);
  document.removeEventListener('keydown', parentKeyDown);
  expect(pendingEvent.defaultPrevented).toBe(true);
  expect(parentKeyDown).not.toHaveBeenCalled();
  expect(pendingRenderer.render).not.toHaveBeenCalled();
  pending.unmount();

  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const camera = renderer.render.mock.calls.at(-1)[1];
  const initialX = camera.position.x;
  const count = renderer.render.mock.calls.length;
  const readyEvent = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  screen.getByRole('application').dispatchEvent(readyEvent);
  expect(readyEvent.defaultPrevented).toBe(true);
  expect(camera.position.x).toBeGreaterThan(initialX);
  expect(renderer.render).toHaveBeenCalledTimes(count + 1);
});

test('a model arriving after disposal releases its meshes without drawing or becoming ready', () => {
  const onReady = jest.fn();
  const onError = jest.fn();
  const dispose = createModelScene({
    canvas: document.createElement('canvas'),
    model: { label: 'Pending', src: '/pending.glb' },
    onReady,
    onError,
  });
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const complete = jest.requireMock('three/examples/jsm/loaders/GLTFLoader.js').pending;
  dispose();
  const THREE = jest.requireMock('three');
  const scene = new THREE.Group();
  const mesh = new THREE.Mesh();
  const secondMesh = new THREE.Mesh();
  secondMesh.material = [{ dispose: jest.fn() }, { dispose: jest.fn() }];
  const geometryDispose = jest.spyOn(mesh.geometry, 'dispose');
  const materialDispose = jest.spyOn(mesh.material, 'dispose');
  const secondGeometryDispose = jest.spyOn(secondMesh.geometry, 'dispose');
  scene.add(mesh);
  scene.add(secondMesh);
  complete({ scene });
  expect(renderer.dispose).toHaveBeenCalledTimes(1);
  expect(geometryDispose).toHaveBeenCalledTimes(1);
  expect(materialDispose).toHaveBeenCalledTimes(1);
  expect(secondGeometryDispose).toHaveBeenCalledTimes(1);
  expect(secondMesh.material[0].dispose).toHaveBeenCalledTimes(1);
  expect(secondMesh.material[1].dispose).toHaveBeenCalledTimes(1);
  expect(renderer.render).not.toHaveBeenCalled();
  expect(onReady).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});

test('resizes and refits the model when the canvas aspect ratio changes', () => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const canvas = screen.getByRole('application');
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const camera = renderer.render.mock.calls.at(-1)[1];
  const originalDistance = Math.hypot(camera.position.x, camera.position.y, camera.position.z);
  Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: 200 });
  Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: 400 });
  resizeCallback([], {} as ResizeObserver);
  expect(renderer.setSize).toHaveBeenLastCalledWith(200, 400, false);
  expect(Math.hypot(camera.position.x, camera.position.y, camera.position.z)).toBeGreaterThan(originalDistance);
});

test('a combined pinch and rotation draws zoom before rotation', () => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const canvas = screen.getByRole('application');
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const camera = renderer.render.mock.calls.at(-1)[1];
  const initialDistance = Math.hypot(camera.position.x, camera.position.y, camera.position.z);
  const positions: { x: number; y: number; z: number }[] = [];
  renderer.render.mockImplementation((_scene: unknown, currentCamera: typeof camera) => {
    positions.push({ ...currentCamera.position });
  });
  fireEvent.touchStart(canvas, { touches: [{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }] });
  const count = renderer.render.mock.calls.length;
  const event = new Event('touchmove', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: [{ clientX: 10, clientY: 20 }, { clientX: 130, clientY: 20 }] });
  canvas.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(camera.position.x).toBeCloseTo(initialDistance * 5 / 6 * Math.cos(0.55) * Math.sin(Math.PI / 4 - 0.2));
  expect(camera.position.y).toBeCloseTo(initialDistance * 5 / 6 * Math.sin(0.55));
  expect(camera.position.z).toBeCloseTo(initialDistance * 5 / 6 * Math.cos(0.55) * Math.cos(Math.PI / 4 - 0.2));
  expect(renderer.render).toHaveBeenCalledTimes(count + 2);
  expect(positions[0].x).toBeCloseTo(initialDistance * 5 / 6 * Math.cos(0.35) * Math.sin(Math.PI / 4));
  expect(positions[0].y).toBeCloseTo(initialDistance * 5 / 6 * Math.sin(0.35));
  expect(positions[1].x).toBeCloseTo(camera.position.x);
  expect(positions[1].y).toBeCloseTo(camera.position.y);
  expect(positions[1].z).toBeCloseTo(camera.position.z);
});

test('a two-finger move from zero distance rotates without zooming', () => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const canvas = screen.getByRole('application');
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  const camera = renderer.render.mock.calls.at(-1)[1];
  const initialDistance = Math.hypot(camera.position.x, camera.position.y, camera.position.z);
  fireEvent.touchStart(canvas, { touches: [{ clientX: 0, clientY: 0 }, { clientX: 0, clientY: 0 }] });
  const count = renderer.render.mock.calls.length;
  const event = new Event('touchmove', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: [{ clientX: 10, clientY: 20 }, { clientX: 30, clientY: 20 }] });
  canvas.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(Math.hypot(camera.position.x, camera.position.y, camera.position.z)).toBeCloseTo(initialDistance);
  expect(camera.position.y).toBeCloseTo(initialDistance * Math.sin(0.55));
  expect(renderer.render).toHaveBeenCalledTimes(count + 1);
});

test('hides separation when explode is not requested', () => {
  render(<ModelViewer projectTitle="Example" models={[{ label: 'One', src: '/one.glb' }]} focusOnLoad={false} onShowPhotos={() => {}} />);
  expect(screen.queryByRole('slider')).not.toBeInTheDocument();
});

test('offers a photo fallback on load error and disposes the renderer', () => {
  const showPhotos = jest.fn();
  const { unmount } = render(<ModelViewer projectTitle="Example" models={[{ label: 'Broken', src: '/broken.glb' }]} focusOnLoad={false} onShowPhotos={showPhotos} />);
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  fireEvent.click(screen.getByRole('button', { name: 'Show photos' }));
  expect(showPhotos).toHaveBeenCalledTimes(1);
  unmount();
  expect(renderer.dispose).toHaveBeenCalledTimes(1);
});
