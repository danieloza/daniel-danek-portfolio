import { createHelmet } from './helmet.js';
import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NoToneMapping,
  OrthographicCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  WireframeGeometry,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Camera-projected color contains the lighting of the reference portrait.
// Retain the UVs and alpha while avoiding a second lighting pass over that image.
function referenceMaterial(material) {
  if (material.isMeshBasicMaterial || (!material.map && !material.emissiveMap)) return material;
  return new MeshBasicMaterial({
    map: material.map || material.emissiveMap,
    color: material.map ? material.color : new Color(0xffffff),
    alphaMap: material.alphaMap,
    alphaTest: material.alphaTest,
    transparent: material.transparent,
    opacity: material.opacity,
    side: material.side,
    vertexColors: material.vertexColors,
    depthWrite: material.depthWrite,
  });
}

export async function mountPortrait(canvas, modelUrl, onFailure) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  const pivot = new Group();
  scene.add(pivot, new AmbientLight(0xdddcff, 1.65));
  const key = new DirectionalLight(0xfff2ff, 2.45);
  key.position.set(-2, 4, 5);
  const rim = new DirectionalLight(0x83aaff, 2);
  rim.position.set(3, 1, -2);
  scene.add(key, rim);

  const meshes = [];
  const helmetParts = [];
  const shell = new Group();
  let helmet;
  const materials = new Set();
  const geometries = new Set();
  const textures = new Set();
  const referenceMaterials = new Map();
  const size = new Vector3();
  const wireFills = new Map();
  let wireLines;
  let wireEnabled = false;
  let disposed = false;
  let lost = false;
  let ready = false;
  let frame = 0;
  let previousWidth = 0;
  let previousHeight = 0;
  let previousDpr = 0;
  // The helmet wireframe pulses only while it is drawn, on screen, and motion is welcome.
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let onScreen = true;
  let pulseFrame = 0;
  let lastPulse = 0;

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(pulseFrame);
    helmet?.clear();
    observer.disconnect();
    watcher.disconnect();
    still.removeEventListener('change', pulse);
    window.removeEventListener('resize', schedule);
    canvas.removeEventListener('webglcontextlost', handleLoss);
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    const bitmaps = new Set();
    textures.forEach((texture) => {
      if (texture.source?.data?.close) bitmaps.add(texture.source.data);
      texture.dispose();
    });
    bitmaps.forEach((bitmap) => bitmap.close());
    scene.clear();
    renderer.dispose();
  }

  function handleLoss(event) {
    event.preventDefault();
    lost = true;
    if (ready && !disposed) {
      dispose();
      onFailure?.(new Error('WebGL context lost'));
    }
  }

  function render() {
    frame = 0;
    if (disposed || lost) return;
    // clientWidth/Height deliberately ignore the scroll transform on the scene.
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width !== previousWidth || height !== previousHeight || dpr !== previousDpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      const aspect = width / height;
      // Same center, scale and aspect as the camera in build_portrait.py.
      const halfHeight = 1.74 * Math.max(1, 1196 / 1360 / aspect);
      renderer.getDrawingBufferSize(helmet.frameSize);
      camera.left = -halfHeight * aspect;
      camera.right = halfHeight * aspect;
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      previousWidth = width;
      previousHeight = height;
      previousDpr = dpr;
    }
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  function schedule() {
    if (!ready || disposed || lost || frame) return;
    frame = requestAnimationFrame(() => {
      try {
        render();
      } catch (error) {
        dispose();
        onFailure?.(error);
      }
    });
  }

  function pulse() {
    if (pulseFrame || !ready || disposed || lost || !onScreen || still.matches || !helmet.pulsing()) return;
    pulseFrame = requestAnimationFrame(function step(now) {
      pulseFrame = 0;
      if (disposed || lost || !onScreen || still.matches || !helmet.pulsing()) return;
      // About 30 frames a second is smooth enough for a slow sweep.
      if (now - lastPulse > 32) {
        lastPulse = now;
        helmet.tick(now);
        schedule();
      }
      pulseFrame = requestAnimationFrame(step);
    });
  }

  const observer = new ResizeObserver(schedule);
  const watcher = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    pulse();
  });
  canvas.addEventListener('webglcontextlost', handleLoss);
  try {
    const { scene: model } = await new GLTFLoader().loadAsync(modelUrl);
    model.traverse((object) => {
      if (object.name.startsWith('Helmet_') && (object.isMesh || object.isLineSegments)) {
        helmetParts.push(object);
        return;
      }
      if (!object.isMesh) return;
      geometries.add(object.geometry);
      const source = Array.isArray(object.material) ? object.material : [object.material];
      const mapped = source.map((material) => {
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
        if (!referenceMaterials.has(material)) {
          const next = referenceMaterial(material);
          referenceMaterials.set(material, next);
          materials.add(next);
        }
        return referenceMaterials.get(material);
      });
      object.material = Array.isArray(object.material) ? mapped : mapped[0];
      meshes.push({ object, surface: object.material, lines: null });
    });
    const bounds = new Box3().setFromObject(model, true);
    if (!meshes.length || bounds.isEmpty()) throw new Error('Empty portrait model');
    if (lost || renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
    bounds.getSize(size);
    const origin = new Vector3(0.048, 0.132, 0);
    for (const part of helmetParts) {
      shell.add(part);
      part.position.sub(origin);
    }
    helmet = createHelmet(helmetParts, { materials, geometries, textures }, schedule, new URL('sponsors/', modelUrl).href);
    model.position.sub(origin);
    pivot.add(model);
    scene.add(shell);
    const reach = Math.max(size.length(), 0.1);
    camera.position.set(0, 0, reach * 2);
    camera.near = reach * 0.01;
    camera.far = reach * 4;
    render();
    ready = true;
    observer.observe(canvas);
    watcher.observe(canvas);
    still.addEventListener('change', pulse);
    window.addEventListener('resize', schedule, { passive: true });
    pulse();
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    pose(yaw = 0, pitch = 0) {
      if (disposed || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
      if (pivot.rotation.y === yaw && pivot.rotation.x === pitch) return;
      pivot.rotation.set(pitch, yaw, 0, 'YXZ');
      shell.rotation.set(pitch * 1.25, yaw * 1.2, 0, 'YXZ');
      schedule();
    },
    stroke: helmet.stroke,
    clearStroke() {
      helmet.clear();
      schedule();
    },
    mode(name) {
      helmet.mode(name);
      pulse();
      const enabled = name === 'wire';
      if (disposed || wireEnabled === Boolean(enabled)) return;
      wireEnabled = Boolean(enabled);
      if (wireEnabled && !wireLines) {
        wireLines = new LineBasicMaterial({
          color: 0xcbbaff,
          transparent: true,
          opacity: 0.53,
          depthWrite: false,
        });
        materials.add(wireLines);
      }
      for (const entry of meshes) {
        if (!entry.lines) {
          const geometry = new WireframeGeometry(entry.object.geometry);
          if (!wireFills.has(entry.surface)) {
            const material = new MeshStandardMaterial({
              map: entry.surface.map || null,
              color: 0x594c96,
              roughness: 0.82,
              emissive: 0x0b0624,
              flatShading: true,
              side: DoubleSide,
              polygonOffset: true,
              polygonOffsetFactor: 1,
              polygonOffsetUnits: 1,
            });
            wireFills.set(entry.surface, material);
            materials.add(material);
          }
          geometries.add(geometry);
          entry.lines = new LineSegments(geometry, wireLines);
          entry.object.add(entry.lines);
        }
        entry.lines.visible = wireEnabled;
        entry.object.material = wireEnabled ? wireFills.get(entry.surface) : entry.surface;
      }
      schedule();
    },
    dispose,
  };
}
export { mountEmblem } from './emblem.js';
