import {
  AmbientLight,
  CanvasTexture,
  DirectionalLight,
  EquirectangularReflectionMapping,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  Shape,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';

// A softbox panorama keeps the machined edges readable as the mark turns.
function studioTexture() {
  const panel = document.createElement('canvas');
  panel.width = 768;
  panel.height = 384;
  const ctx = panel.getContext('2d');
  ctx.fillStyle = '#141127';
  ctx.fillRect(0, 0, panel.width, panel.height);
  ctx.filter = 'blur(6px)';
  ctx.fillStyle = '#faf4ff';
  ctx.fillRect(0, 22, 768, 95);
  ctx.fillRect(180, 130, 48, 225);
  ctx.fillRect(591, 92, 83, 163);
  ctx.fillStyle = '#966bff';
  ctx.fillRect(370, 130, 164, 112);
  ctx.fillRect(0, 295, 768, 90);
  ctx.fillStyle = '#6fcdff';
  ctx.fillRect(54, 74, 92, 210);
  const texture = new CanvasTexture(panel);
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function logoShape() {
  // Same outline as the header mark, with Y pointing up in world space.
  const main = new Shape();
  main.moveTo(8, -3);
  main.lineTo(26, -3);
  main.bezierCurveTo(36, -3, 41.5, -9.7, 38.5, -17.8);
  main.bezierCurveTo(35.7, -25.3, 30, -29, 20, -29);
  main.lineTo(2, -29);
  main.lineTo(5.2, -21);
  main.lineTo(21.4, -21);
  main.bezierCurveTo(25.4, -21, 28.7, -19.4, 30.1, -16);
  main.bezierCurveTo(31.5, -12.6, 29.6, -10.7, 25.2, -10.7);
  main.lineTo(14.6, -10.7);
  main.closePath();
  const cut = new Shape();
  cut.moveTo(8.2, -12);
  cut.lineTo(15, -19.1);
  cut.lineTo(2.9, -19.1);
  cut.lineTo(5.7, -12);
  cut.closePath();
  return new ExtrudeGeometry([main, cut], {
    depth: 2.8,
    bevelSegments: 5,
    bevelThickness: 0.32,
    bevelSize: 0.32,
    curveSegments: 50,
  }).center();
}

export function mountEmblem(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new Scene();
  const camera = new OrthographicCamera(-28, 28, 28, -28, 1, 200);
  camera.position.z = 100;
  const emblem = new Group();
  scene.environment = studioTexture();
  const key = new DirectionalLight(0xfffaff, 2.1);
  key.position.set(-4, 3, 2);
  const rim = new DirectionalLight(0xb199ff, 2.3);
  rim.position.set(1, 1, -2);
  scene.add(emblem, key, rim, new AmbientLight(0xa6a0fa, 0.55));
  const geometry = logoShape();
  const layers = [0x625e95, 0xaa7dff, 0xd7c3ff].map((color, i) => {
    const material = new MeshStandardMaterial({
      color,
      metalness: 0.79,
      roughness: 0.22,
      envMapIntensity: 1.5,
    });
    const plate = new Mesh(geometry, material);
    emblem.add(plate);
    if (i === 1) {
      plate.scale.z = 0.42;
      material.emissive.set(0x7538d0);
    }
    return plate;
  });
  let last;
  let lost = false;

  function draw(progress) {
    if (lost || progress === last) return;
    last = progress;
    const spread = 3.6 + 4.6 * Math.abs(progress - 0.65);
    layers.forEach((plate, i) => {
      plate.position.z = (i - 1) * spread;
    });
    emblem.rotation.set(-0.45 + progress * 0.52, -1.15 + progress * 1.7, 0.32 - progress * 0.49);
    renderer.render(scene, camera);
  }

  function resize() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(width, height, false);
    const aspect = width / height;
    const scale = 23.5 * Math.max(1, 1 / aspect);
    camera.top = scale;
    camera.bottom = -scale;
    camera.left = -scale * aspect;
    camera.right = scale * aspect;
    camera.updateProjectionMatrix();
    const progress = last ?? 0.42;
    last = undefined;
    draw(progress);
  }

  const observer = new ResizeObserver(resize);
  canvas.addEventListener(
    'webglcontextlost',
    () => {
      lost = true;
      canvas.parentElement.classList.remove('rendered');
      observer.disconnect();
      scene.environment.dispose();
      geometry.dispose();
      layers.forEach((layer) => layer.material.dispose());
      renderer.dispose();
    },
    { once: true },
  );
  resize();
  observer.observe(canvas);
  canvas.parentElement.classList.add('rendered');
  return draw;
}
