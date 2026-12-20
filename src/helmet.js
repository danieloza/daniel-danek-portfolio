import {
  CanvasTexture,
  DoubleSide,
  LineBasicMaterial,
  LineSegments,
  ShaderMaterial,
  Vector2,
  WireframeGeometry,
} from 'three';

// The shell and visor are UV unwrapped in helmet.py. Draw one custom livery
// in that coordinate system, independent of screen size and viewing angle.
function paintShell() {
  const paint = document.createElement('canvas');
  paint.width = 3072;
  paint.height = 1536;
  const ctx = paint.getContext('2d');
  ctx.scale(1.5, 1.5);
  ctx.translate(1024, 0);
  const base = ctx.createLinearGradient(0, 0, 0, 1024);
  base.addColorStop(0, '#d3bdff');
  base.addColorStop(0.26, '#8661f2');
  base.addColorStop(0.39, '#42299a');
  base.addColorStop(0.79, '#19152d');
  base.addColorStop(1, '#7b47e8');
  ctx.fillStyle = base;
  ctx.fillRect(-1024, 0, 2048, 1024);

  function stripe(path, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(path));
  }
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.scale(sign, 1);
    stripe('M86 -18 L88 160 L238 330 L610 275', '#19152d', 108);
    stripe('M130 -18 L130 151 L258 292 L580 254', '#7ef5ff', 9);
    stripe('M20 -8 L23 177 L220 385 L720 300', '#f3edff', 8);
    stripe('M0 812 L113 842 L403 679 L710 770', '#9d77ff', 42);
    stripe('M0 805 L112 833 L402 670 L710 761', '#8ddfff', 7);
    stripe('M20 980 L155 902 L365 882 L620 688', '#10101e', 42);
    stripe('M28 989 L164 908 L365 888 L637 705', '#e3dcff', 7);
    stripe('M33 957 L177 880 L375 855', '#a8ceff', 3);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = '#0a0a13';
      ctx.beginPath();
      ctx.roundRect(97 + i * 18, 826 - i * 8, 10, 52, 4);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.fillStyle = '#101123';
  ctx.fillRect(-488, 302, 976, 130);
  ctx.fillStyle = '#b7a3ff';
  ctx.fillRect(-488, 307, 976, 5);
  ctx.fillStyle = 'white';
  ctx.textAlign = 'center';
  ctx.font = 'italic 800 59px "Barlow Condensed", sans-serif';
  ctx.fillText('DANIELOZA', 0, 382, 315);
  ctx.save();
  ctx.translate(-65, 836);
  ctx.scale(3.1, 3.1);
  ctx.fill(new Path2D(document.querySelector('#mark path').getAttribute('d')));
  ctx.fill(new Path2D(document.querySelector('#mark path:last-child').getAttribute('d')));
  ctx.restore();
  const texture = new CanvasTexture(paint);
  texture.flipY = false;
  return texture;
}

const vertexShader = `
  varying vec2 wrap;
  varying vec3 viewNormal;
  void main() {
    wrap = uv;
    viewNormal = normalMatrix * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

const fragmentShader = `
  uniform sampler2D livery;
  uniform sampler2D trail;
  uniform vec2 frameSize;
  uniform bool visor;
  uniform bool full;
  varying vec2 wrap;
  varying vec3 viewNormal;
  void main() {
    vec2 screen = gl_FragCoord.xy / frameSize;
    float ripple = sin(27.*screen.x + sin(15.*screen.y)) * sin(29.*screen.y);
    vec2 shift = .014 * vec2(ripple, sin(19.*screen.x + 7.*screen.y));
    float brush = texture2D(trail, screen + shift).a;
    float alpha = full ? 1. : smoothstep(.08,.72,brush + .065 * ripple);
    if (alpha < .01) discard;
    vec3 n = normalize(viewNormal);
    if (n.z < 0.) n = -n;
    float rim = pow(1. - n.z, 3.);
    vec3 reflection = reflect(vec3(0.,0.,-1.), n);
    float sky = smoothstep(.04, .85, reflection.y);
    float key = max(0., dot(n, normalize(vec3(-.6,.7,.5))));
    float glare = pow(max(0.,dot(n,normalize(vec3(-.50,.52,.7)))),28.);
    float softbox = 1. - smoothstep(.025,.10,abs(reflection.y - .54 + reflection.x*.18));
    float edgeLight = pow(abs(reflection.x), 18.);
    vec3 ink = texture2D(livery, wrap).rgb;
    vec3 light = vec3(.52,.38,1.)*rim + vec3(.51,.8,1.)*edgeLight*.36;
    vec3 color = ink * (.62 + .45*key) + light + glare*.51 + softbox*.12;
    if (visor) {
      float bevel = min(wrap.y, 1. - wrap.y);
      color = vec3(.025,.025,.054) + vec3(.14,.11,.34)*sky;
      color += light*.8 + vec3(.55,.74,1.)*softbox*.29 + glare*.21;
      float horizon = reflection.y - reflection.x*.135;
      color += vec3(.11,.18,.27) * exp(-abs(horizon-.31)*13.);
      color += vec3(.32,.23,.47) * exp(-abs(horizon-.35)*135.);
      color += vec3(.03,.065,.09) * (1.-smoothstep(.15,.55,abs(reflection.y)));
      if (bevel < .065) color *= .37;
      if (bevel < .014) color += vec3(.31,.28,.53);
      if (abs(wrap.x-.5) > .176) color *= .5;
    }
    gl_FragColor = vec4(color, alpha);
  }
`;

// One small mask is shared by the four 3D surfaces. Repaint only during
// pointer movement and while the last part of the trail is fading.
export function createHelmet(parts, resources, schedule) {
  const { materials, geometries, textures } = resources;
  const brush = document.createElement('canvas');
  brush.width = 180;
  brush.height = 204;
  const ctx = brush.getContext('2d');
  const trail = new CanvasTexture(brush);
  const livery = paintShell();
  textures.add(trail);
  textures.add(livery);
  const frameSize = new Vector2();
  const full = { value: false };
  const points = [];
  let hidden = false;
  let previous;
  let frame = 0;
  let lastTime = 0;
  const lines = [];

  for (const part of parts) {
    const visor = part.name === 'Helmet_Visor';
    const surface = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      side: DoubleSide,
      uniforms: {
        visor: { value: visor },
        livery: { value: livery },
        trail: { value: trail },
        frameSize: { value: frameSize },
        full,
      },
    });
    materials.add(part.material);
    materials.add(surface);
    part.material = surface;
    part.renderOrder = 3;
    const geometry = new WireframeGeometry(part.geometry);
    const wire = new LineBasicMaterial({
      color: 0xcac1ff,
      transparent: true,
      opacity: visor ? 0.032 : 0.14,
      depthWrite: false,
    });
    const grid = new LineSegments(geometry, wire);
    grid.renderOrder = 2;
    lines.push(grid);
    part.add(grid);
    materials.add(wire);
    geometries.add(geometry);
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
    mode(name) {
      hidden = name === 'wire';
      full.value = name === 'helmet';
      clear();
      parts.forEach((part) => {
        part.visible = !hidden;
      });
      lines.forEach((grid) => {
        grid.visible = !full.value;
      });
      schedule();
    },
    stroke(u, v) {
      if (hidden || full.value) return;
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
