import { fireEvent, render, screen } from '@testing-library/react';
import ModelViewer from '@/components/engineering/ModelViewer';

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
  GLTFLoader: class {
    load(src: string, onLoad: (value: unknown) => void, _progress?: unknown, onError?: () => void) {
      if (src === '/broken.glb') { onError?.(); return; }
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

test('pinch zoom prevents the browser gesture and renders the model', () => {
  render(<ModelViewer projectTitle="Example" models={models} focusOnLoad={false} onShowPhotos={() => {}} />);
  const canvas = screen.getByRole('application');
  const renderer = jest.mocked(jest.requireMock('three').WebGLRenderer).mock.results.at(-1)?.value;
  fireEvent.touchStart(canvas, { touches: [{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }] });
  const count = renderer.render.mock.calls.length;
  const event = new Event('touchmove', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: [{ clientX: 0, clientY: 0 }, { clientX: 150, clientY: 0 }] });
  canvas.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(renderer.render.mock.calls.length).toBeGreaterThan(count);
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
