import { Box3, CanvasTexture, Color, DoubleSide, ShaderMaterial, Vector2, Vector3 } from 'three';

const TAU = Math.PI * 2;
// helmet.py maps the shell's azimuth to U (front in the middle) and these drawing heights to V.
const LIVERY_TOP = -54;
const LIVERY_HEIGHT = 974;
// The visor's UVs: U runs pivot to pivot, V counts drawing pixels down from its top edge / 226.
const VISOR_SPAN = 2 * 1.48;
const VISOR_DEPTH = 226;
const KIND = { Helmet_Shell: 0, Helmet_Visor: 1, Helmet_Intakes: 3 };
const WIREFRAME = new Set(['Helmet_Grid', 'Helmet_Outline']);

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function bezier([a, b, c, d], t) {
  const s = 1 - t;
  return [0, 1].map((i) => s * s * s * a[i] + 3 * s * s * t * b[i] + 3 * s * t * t * c[i] + t * t * t * d[i]);
}

function brandMark() {
  return [...document.querySelectorAll('#mark path')].map((path) => new Path2D(path.getAttribute('d')));
}

// White pearl paint with hand-brushed blue strokes, mirrored on both sides of the helmet.
// Paths are cubic curves in helmet space: [azimuth in radians, drawing height].
function paintLivery() {
  const paint = document.createElement('canvas');
  paint.width = 2048;
  paint.height = 1024;
  const ctx = paint.getContext('2d');
  const at = (u, y) => [(0.5 + u / TAU) * paint.width, ((y - LIVERY_TOP) / LIVERY_HEIGHT) * paint.height];
  const random = seeded(44);

  const base = ctx.createLinearGradient(0, 0, 0, paint.height);
  base.addColorStop(0, '#fbfcff');
  base.addColorStop(0.62, '#eff2fb');
  base.addColorStop(1, '#dde3f3');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, paint.width, paint.height);

  function sides(path) {
    return [-1, 1].map((side) =>
      Array.from({ length: 41 }, (_, i) => {
        const [u, y] = bezier(path, i / 40);
        return at(u * side, y);
      }),
    );
  }

  function wash(u, y, radius, color) {
    for (const side of [-1, 1]) {
      const [x, z] = at(u * side, y);
      const glow = ctx.createRadialGradient(x, z, 0, x, z, radius);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, z - radius, radius * 2, radius * 2);
    }
  }

  // A tapered body of paint, then many thin bristles over it for the dragged, ragged edges.
  function brush(path, width, from, to, { bristles = 70, alpha = 0.82 } = {}) {
    for (const points of sides(path)) {
      const across = points.map((point, i) => {
        const [px, py] = points[Math.max(i - 1, 0)];
        const [nx, ny] = points[Math.min(i + 1, 40)];
        const length = Math.hypot(nx - px, ny - py) || 1;
        // Full pressure early in the stroke, lifting off toward its end.
        const t = i / 40;
        const half = (width / 2) * Math.min(1, t * 6) * (1 - 0.75 * t * t);
        return [(-(ny - py) / length) * half, ((nx - px) / length) * half];
      });
      const tone = ctx.createLinearGradient(...points[0], ...points[40]);
      tone.addColorStop(0, from);
      tone.addColorStop(1, to);
      ctx.fillStyle = tone;
      ctx.globalAlpha = alpha * 0.62;
      ctx.beginPath();
      points.forEach(([x, y], i) => ctx.lineTo(x + across[i][0] * 0.8, y + across[i][1] * 0.8));
      for (let i = 40; i >= 0; i--) ctx.lineTo(points[i][0] - across[i][0] * 0.8, points[i][1] - across[i][1] * 0.8);
      ctx.fill();
      for (let b = 0; b < bristles; b++) {
        const offset = (random() - 0.5) * width;
        const start = Math.floor(random() * 6);
        const end = 40 - Math.floor(random() * 11);
        // A few bristles run dry and leave pale streaks through the paint.
        const dry = random() < 0.12;
        ctx.strokeStyle = dry ? 'rgba(255,255,255,.9)' : tone;
        ctx.globalAlpha = dry ? 0.35 : alpha * (0.25 + 0.6 * random());
        ctx.lineWidth = dry ? 1 + random() : 1 + random() * 3.5;
        ctx.beginPath();
        for (let i = start; i <= end; i++) {
          const [px, py] = points[Math.max(i - 1, 0)];
          const [nx, ny] = points[Math.min(i + 1, 40)];
          const length = Math.hypot(nx - px, ny - py) || 1;
          // The brush lifts off the shell toward the end of the stroke.
          const spread = offset * (1 - 0.55 * (i / 40));
          const x = points[i][0] - ((ny - py) / length) * spread;
          const y = points[i][1] + ((nx - px) / length) * spread;
          if (i === start) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function pinstripe(path, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    for (const points of sides(path)) {
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  }

  wash(0.3, 40, 170, 'rgba(100,181,255,.16)');
  wash(0.65, 760, 150, 'rgba(75,109,255,.18)');
  wash(1.6, 590, 190, 'rgba(123,92,255,.15)');
  wash(2.6, 300, 170, 'rgba(58,91,255,.15)');

  // Crown chevron: from the center line over the forehead, back past the visor pivots.
  brush([[0.05, -20], [0.45, 20], [1.0, 150], [1.75, 330]], 150, '#1736c8', '#58b4ff', { bristles: 95 });
  brush([[0.1, 10], [0.55, 60], [1.05, 170], [1.65, 300]], 40, '#bfe9ff', '#ffffff', { bristles: 30, alpha: 0.6 });
  brush([[0, 95], [0.6, 135], [1.15, 250], [1.9, 430]], 16, '#2448e0', '#7a5cff', { bristles: 14 });
  pinstripe([[0.02, 62], [0.5, 106], [1.1, 230], [1.8, 400]], '#0c1450', 3);
  // Side swoosh behind the pivots, and the back of the crown.
  brush([[1.25, 520], [1.7, 470], [2.25, 520], [2.95, 640]], 170, '#1c2fb5', '#6a4cff', { bristles: 105 });
  brush([[1.35, 500], [1.8, 455], [2.3, 495], [2.9, 600]], 30, '#9fe3ff', '#e8f6ff', { bristles: 26, alpha: 0.55 });
  brush([[1.8, 80], [2.3, 60], [2.8, 120], [3.1, 230]], 130, '#2a55f0', '#1b2a9a', { bristles: 80 });
  brush([[2.2, 330], [2.6, 420], [2.9, 560], [3.1, 760]], 110, '#5b3df0', '#1a2a9c', { bristles: 70 });
  // Chin bar.
  brush([[0, 900], [0.35, 860], [0.8, 720], [1.25, 610]], 120, '#2a2bd0', '#4fa8ff', { bristles: 85 });
  brush([[0.05, 880], [0.4, 835], [0.85, 705], [1.2, 625]], 24, '#cdeeff', '#ffffff', { bristles: 20, alpha: 0.5 });
  pinstripe([[0, 822], [0.45, 782], [0.9, 662], [1.3, 582]], '#0c1450', 3);
  pinstripe([[0, 872], [1, 852], [2, 832], [3.1, 820]], '#0c1450', 4);

  // DANIELOZA on the chin bar, mark and name in the site's violet.
  const mark = brandMark();
  const [cx, cy] = at(0, 712);
  ctx.save();
  ctx.translate(cx - 104, cy);
  ctx.scale(1.25, 1.45);
  ctx.translate(-21, -16);
  ctx.fillStyle = '#8b5cff';
  mark.forEach((path) => ctx.fill(path));
  ctx.restore();
  ctx.save();
  ctx.translate(cx + 26, cy + 2);
  ctx.scale(0.85, 1);
  const violet = ctx.createLinearGradient(-120, 0, 120, 0);
  violet.addColorStop(0, '#7f5cff');
  violet.addColorStop(1, '#3b5bff');
  ctx.font = 'italic 800 58px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = violet;
  ctx.fillText('DANIELOZA', 0, 0);
  ctx.restore();

  // The driver's name along the lower sides, as on a race helmet.
  ctx.fillStyle = '#0c1450';
  ctx.textAlign = 'center';
  ctx.font = 'italic 800 46px "Barlow Condensed", sans-serif';
  for (const side of [-1, 1]) {
    const [x, y] = at(1.62 * side, 724);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.05 * side);
    ctx.scale(0.87, 1);
    ctx.fillText('DANIEL DANEK', 0, 0);
    ctx.restore();
  }

  const texture = new CanvasTexture(paint);
  texture.flipY = false;
  texture.anisotropy = 4;
  // A decal centred at (azimuth, drawing height), `height` drawing pixels tall. The texture
  // stretches the shell's width a little, so decals are drawn narrower to keep their shape.
  function decal(image, u, y, height, squeeze = 0.85) {
    const [x, z] = at(u, y);
    const h = (height / LIVERY_HEIGHT) * paint.height;
    const w = (h * image.naturalWidth * squeeze) / image.naturalHeight;
    ctx.drawImage(image, x - w / 2, z - h / 2, w, h);
    texture.needsUpdate = true;
  }
  return { texture, decal };
}

// The name strip across the top of the visor. Everything outside it stays transparent, and
// the shader renders the iridium glass there.
function paintVisor() {
  const paint = document.createElement('canvas');
  paint.width = 1024;
  paint.height = 256;
  const ctx = paint.getContext('2d');
  const height = (46 / VISOR_DEPTH) * paint.height;
  const left = (0.5 - 1.1 / VISOR_SPAN) * paint.width;
  const width = paint.width - 2 * left;
  const band = ctx.createLinearGradient(0, 0, 0, height);
  band.addColorStop(0, '#1b2160');
  band.addColorStop(1, '#090c2a');
  ctx.fillStyle = band;
  ctx.beginPath();
  ctx.roundRect(left, 0, width, height, [0, 0, 14, 14]);
  ctx.fill();
  ctx.fillStyle = '#8b5cff';
  ctx.fillRect(left, height - 3, width, 3);
  const mark = brandMark();
  for (const x of [left + 40, left + width - 40]) {
    ctx.save();
    ctx.translate(x, height / 2);
    ctx.scale(0.62, 0.76);
    ctx.translate(-21, -16);
    ctx.fillStyle = '#b79bff';
    mark.forEach((path) => ctx.fill(path));
    ctx.restore();
  }
  const texture = new CanvasTexture(paint);
  texture.flipY = false;
  // The sponsor logo in the middle of the strip, or the site's name if it does not load.
  function label(image) {
    ctx.save();
    ctx.translate(paint.width / 2, height / 2);
    if (image) {
      const h = 28;
      const w = (h * image.naturalWidth * 0.83) / image.naturalHeight;
      ctx.drawImage(image, -w / 2, -h / 2, w, h);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'italic 800 44px "Barlow Condensed", sans-serif';
      ctx.scale(0.82, 1);
      ctx.fillText('DANIELOZA', 0, 1);
    }
    ctx.restore();
    texture.needsUpdate = true;
  }
  return { texture, label };
}

function loadImage(url) {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  return image.decode().then(() => image);
}

const surfaceVertex = `
  varying vec2 wrap;
  varying vec3 viewNormal;
  varying vec3 viewPosition;
  void main() {
    wrap = uv;
    vec4 view = modelViewMatrix * vec4(position, 1.);
    viewPosition = view.xyz;
    viewNormal = normalMatrix * normal;
    gl_Position = projectionMatrix * view;
  }
`;

const surfaceFragment = `
  uniform sampler2D paint;
  uniform sampler2D trail;
  uniform vec2 frameSize;
  uniform bool full;
  uniform float kind;
  varying vec2 wrap;
  varying vec3 viewNormal;
  varying vec3 viewPosition;

  // Blue iridium: deep at the top edge, a bright cyan band, violet toward the chin, a
  // thin-film tint at grazing angles and a studio streak that slides as the helmet turns.
  vec3 iridium(vec3 r, float fresnel) {
    // Same edges as visor_edges() in helmet.py, to measure height within the visor.
    float u = abs(wrap.x * 2. - 1.) * 1.48;
    float top = 360. + 58. * smoothstep(.7, 1.48, u);
    float bottom = 576. + 10. * (1. - smoothstep(0., .55, u)) - 106. * smoothstep(.75, 1.48, u);
    float h = wrap.y * 226. / (bottom - top);
    vec3 color = mix(vec3(.02, .05, .22), vec3(.06, .3, .95), smoothstep(.12, .42, h));
    color = mix(color, vec3(.4, .88, 1.), .75 * exp(-pow((h - .52) / .14, 2.)));
    color = mix(color, vec3(.32, .14, .7), smoothstep(.68, 1., h));
    color = mix(color, vec3(.55, .25, .95), .5 * fresnel);
    color += vec3(.75, .92, 1.) * .6 * exp(-pow((r.x + .22) / .07, 2.)) * smoothstep(.15, .5, h);
    return color;
  }

  void main() {
    float alpha = 1.;
    if (!full) {
      vec2 screen = gl_FragCoord.xy / frameSize;
      float ripple = sin(27.*screen.x + sin(15.*screen.y)) * sin(29.*screen.y);
      vec2 shift = .014 * vec2(ripple, sin(19.*screen.x + 7.*screen.y));
      alpha = smoothstep(.08, .72, texture2D(trail, screen + shift).a + .065 * ripple);
    }
    if (alpha < .01) discard;
    vec3 n = normalize(viewNormal);
    if (!gl_FrontFacing) n = -n;
    vec3 eye = normalize(-viewPosition);
    vec3 r = reflect(-eye, n);
    float fresnel = pow(1. - max(dot(n, eye), 0.), 3.);
    float key = max(dot(n, normalize(vec3(-.55, .65, .55))), 0.);
    float fill = max(dot(n, normalize(vec3(.7, .1, .6))), 0.);
    float softbox = smoothstep(.38, .55, r.y) * (1. - smoothstep(.78, .95, r.y));
    float strip = exp(-pow((r.x + .55) / .06, 2.)) * smoothstep(-.4, .3, r.y);
    vec3 rim = vec3(.55, .42, 1.) * fresnel;
    vec3 color;
    if (kind < .5) {
      vec3 ink = texture2D(paint, wrap).rgb;
      color = ink * (.4 + .5 * key + .14 * fill) + softbox * .2 + strip * .3 + rim * .4;
    } else if (kind < 1.5) {
      vec4 band = texture2D(paint, wrap);
      color = mix(iridium(r, fresnel), band.rgb * (.6 + .4 * key) + softbox * .14, band.a);
    } else if (kind < 2.5) {
      color = vec3(.05, .055, .075) * (.6 + key) + vec3(.6, .62, .78) * (softbox * .25 + strip * .3) + rim * .3;
    } else {
      color = vec3(.8, .88, 1.) * (.5 + .4 * key) + softbox * .4 + strip * .5;
      alpha *= .5 + .45 * fresnel;
    }
    gl_FragColor = vec4(color, alpha);
  }
`;

// The wireframe breathes, and a bright band sweeps across it diagonally.
const lineVertex = `
  uniform vec3 center;
  varying float sweep;
  varying float facing;
  void main() {
    vec3 offset = position - center;
    sweep = dot(offset.xy, vec2(.6, -.8)) / 1.6;
    facing = (normalMatrix * normalize(offset)).z;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

const lineFragment = `
  uniform float time;
  uniform vec3 tint;
  uniform float base;
  uniform float glow;
  varying float sweep;
  varying float facing;
  void main() {
    float phase = mod(time * .0006, 2.6) - 1.3;
    float band = exp(-pow((sweep - phase) / .16, 2.));
    float wake = .35 * exp(-pow((sweep - phase + .35) / .3, 2.));
    float breath = .8 + .2 * sin(time * .0018);
    float front = mix(.22, 1., smoothstep(-.25, .35, facing));
    gl_FragColor = vec4(mix(tint, vec3(1.), .7 * band), (base * breath + glow * (band + wake)) * front);
  }
`;

// One small mask is shared by every painted surface. Repaint it only during pointer movement
// and while the last part of the trail is fading.
export function createHelmet(parts, resources, schedule, sponsors) {
  const { materials, geometries, textures } = resources;
  const brush = document.createElement('canvas');
  brush.width = 180;
  brush.height = 204;
  const ctx = brush.getContext('2d');
  const trail = new CanvasTexture(brush);
  const { texture: livery, decal } = paintLivery();
  const { texture: strip, label } = paintVisor();
  textures.add(trail);
  textures.add(livery);
  textures.add(strip);
  // Sponsor decals as on the reference race helmet, painted in once their files arrive.
  Promise.all(['redbull', 'ford', 'oracle'].map((name) => loadImage(`${sponsors}${name}.webp`)))
    .then(([redBull, ford, oracle]) => {
      decal(redBull, 0, 268, 150);
      for (const side of [-1, 1]) {
        decal(redBull, 1.95 * side, 522, 128);
        decal(ford, 0.95 * side, 612, 58);
      }
      label(oracle);
      schedule();
    })
    .catch(() => {
      label();
      schedule();
    });
  const frameSize = new Vector2();
  const full = { value: false };
  const time = { value: 0 };
  const center = new Vector3();
  const surfaces = [];
  const lines = [];
  const points = [];
  let previous;
  let frame = 0;
  let lastTime = 0;

  const shell = parts.find((part) => part.name === 'Helmet_Shell');
  new Box3().setFromBufferAttribute(shell.geometry.attributes.position).getCenter(center);

  for (const part of parts) {
    materials.add(part.material);
    geometries.add(part.geometry);
    if (WIREFRAME.has(part.name)) {
      const outline = part.name === 'Helmet_Outline';
      part.material = new ShaderMaterial({
        vertexShader: lineVertex,
        fragmentShader: lineFragment,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          time,
          center: { value: center },
          tint: { value: new Color(0xdcd2ff) },
          base: { value: outline ? 0.62 : 0.17 },
          glow: { value: outline ? 0.38 : 0.6 },
        },
      });
      part.renderOrder = 2;
      lines.push(part);
    } else {
      const kind = KIND[part.name] ?? 2;
      part.material = new ShaderMaterial({
        vertexShader: surfaceVertex,
        fragmentShader: surfaceFragment,
        transparent: true,
        side: DoubleSide,
        uniforms: {
          kind: { value: kind },
          paint: { value: kind === 1 ? strip : livery },
          trail: { value: trail },
          frameSize: { value: frameSize },
          full,
        },
      });
      part.renderOrder = 3;
      surfaces.push(part);
    }
    materials.add(part.material);
  }

  function paint(now) {
    frame = 0;
    ctx.clearRect(0, 0, brush.width, brush.height);
    while (points.length && now - points[0].time > 1450) points.shift();
    for (const point of points) {
      const life = Math.min(1, (1450 - (now - point.time)) / 1230);
      const radius = 37 * life;
      if (radius < 1) continue;
      const gradient = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius);
      gradient.addColorStop(0, 'white');
      gradient.addColorStop(0.62, 'rgba(255,255,255,.82)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(point.x - radius, point.y - radius, radius * 2, radius * 2);
    }
    trail.needsUpdate = true;
    schedule();
    if (points.length) frame = requestAnimationFrame(paint);
  }

  function clear() {
    points.length = 0;
    previous = null;
    cancelAnimationFrame(frame);
    frame = 0;
    ctx.clearRect(0, 0, brush.width, brush.height);
    trail.needsUpdate = true;
  }

  return {
    frameSize,
    clear,
    // The wireframe is drawn, and so pulses, everywhere except the full helmet view.
    pulsing: () => !full.value,
    tick(now) {
      time.value = now;
    },
    mode(name) {
      full.value = name === 'helmet';
      clear();
      surfaces.forEach((part) => (part.visible = name !== 'wire'));
      lines.forEach((part) => (part.visible = !full.value));
      schedule();
    },
    stroke(u, v) {
      if (full.value || !surfaces[0].visible) return;
      const x = u * brush.width;
      const y = v * brush.height;
      const time = performance.now();
      if (previous && time - lastTime < 95) {
        const steps = Math.min(8, Math.ceil(Math.hypot(x - previous.x, y - previous.y) / 8));
        for (let i = 1; i < steps; i++) {
          const t = i / steps;
          points.push({ x: previous.x * (1 - t) + x * t, y: previous.y * (1 - t) + y * t, time });
        }
      }
      previous = { x, y, time };
      if (time - lastTime < 12 && points.length) points[points.length - 1] = previous;
      else points.push(previous);
      lastTime = time;
      if (!frame) frame = requestAnimationFrame(paint);
    },
  };
}
