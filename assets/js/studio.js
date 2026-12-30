// Preserve deep links shared before the introduction of the Polish landing page.
function followProfileLink() {
  if (['#projects', '#stack', '#education', '#contact', '#about'].includes(location.hash)) {
    location.replace('./engineering.html' + location.hash);
  }
}
followProfileLink();
addEventListener('hashchange', followProfileLink);

const root = document.documentElement;
const english = root.lang === 'en';
const languages = document.querySelectorAll('.languages a');
const run = document.querySelector('.intro-run');
const intro = document.querySelector('.intro');
const scene = document.querySelector('.hero-scene');
const stage = document.querySelector('.portrait-stage');
const pad = document.querySelector('.model-pad');
const toolbar = document.querySelector('.viewer-toolbar');
const portrait = document.querySelector('#portrait-canvas');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const mobile = matchMedia('(max-width: 680px), (max-aspect-ratio: 9/11)');
const tracks = document.querySelectorAll('.back-type');
const tape = document.querySelector('.strip-track');
const copy = tape.firstElementChild.cloneNode(true);
copy.setAttribute('aria-hidden', 'true');
tape.append(copy, copy.cloneNode(true));
const header = document.querySelector('.masthead');
const nav = [...document.querySelectorAll('.chapter-nav a, .contact-nav')];
const chapters = nav.map((link) => document.querySelector(link.hash));

const clamp = (number, low = 0, high = 1) => Math.min(high, Math.max(low, number));
const mix = (start, end, ratio) => start + (end - start) * ratio;
const portion = (value, start, end) => clamp((value - start) / (end - start));
let viewer;
let moveEmblem;
const emblem = document.querySelector('#emblem-canvas');
let scrollProgress = 0;
let activeChapter = nav[0];
let cursorX = 0;
let cursorY = 0;
let rotation = 0;
let pitch = 0;
let drag;
let yaw = 0;
let tilt = 0;
let animationId;
let scrollFrame;
let resizing = false;

// Draw the contour field once per size. CSS transforms move it with the camera.
function drawOrbits() {
  const canvas = document.getElementById('orbits');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.scale(dpr, dpr);
  ctx.translate(width * 0.5, height * (mobile.matches ? 0.415 : 0.45));
  const radius = Math.min(width * 0.415, height * 0.45);
  const turn = Math.PI * 2;
  const glow = ctx.createRadialGradient(0, 0, 0.54 * radius, 0, 0, 1.16 * radius);
  glow.addColorStop(0, '#9157fa44');
  glow.addColorStop(0.65, '#622cc320');
  glow.addColorStop(1, '#894fff00');
  ctx.fillStyle = glow;
  ctx.fillRect(-width, -height, width * 2, height * 2);
  for (let ring = 0; ring < 34; ring++) {
    ctx.beginPath();
    for (let i = 0; i <= 192; i++) {
      const t = (i * turn) / 192;
      const e = ring / 33;
      const wave = 0.125 * Math.sin(t * 3 + e * 2) + 0.09 * Math.cos(t * 2 - e);
      const r = radius * (0.78 + e * 0.72 + wave * (0.65 + e * 0.7));
      const x = r * Math.cos(t) - 0.11 * radius * Math.sin(t * 2 + e);
      const y = r * Math.sin(t) * 0.91;
      ctx.lineTo(x, y);
    }
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = 'rgba(177,130,247,' + (0.065 + 0.2 * Math.sin((ring / 33) * Math.PI)) + ')';
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, turn);
  ctx.strokeStyle = '#d1b3ff63';
  ctx.stroke();
  for (let i = 0; i < 180; i++) {
    const t = (turn * i) / 180;
    const edge = radius + 3;
    const length = i % 15 === 0 ? 11 : i % 5 === 0 ? 6 : 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(t) * edge, Math.sin(t) * edge);
    ctx.lineTo(Math.cos(t) * (edge + length), Math.sin(t) * (edge + length));
    ctx.strokeStyle = i % 15 === 0 ? '#efe3ff' : '#cbb1fa8c';
    ctx.stroke();
  }
  for (const [t, angle] of [
    [2.66, 0.18],
    [3.65, 0.085],
    [-0.39, 0.12],
    [0.77, 0.16],
  ]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, t, t + angle);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#c396ff';
    ctx.shadowBlur = 12;
    ctx.shadowColor = '#9972ff';
    ctx.stroke();
  }
}

function pose() {
  animationId = undefined;
  const yawTarget = (rotation + cursorX * 0.102) * (1 - scrollProgress) - 0.2 * scrollProgress;
  const pitchTarget = pitch + cursorY * 0.042;
  const ease = motion.matches || drag ? 1 : 0.17;
  const delta = Math.abs(yawTarget - yaw) + Math.abs(pitchTarget - tilt);
  yaw = mix(yaw, yawTarget, delta < 0.001 ? 1 : ease);
  tilt = mix(tilt, pitchTarget, delta < 0.001 ? 1 : ease);
  viewer?.pose(yaw, tilt);
  if (delta >= 0.001 && ease < 1) animatePose();
}

function animatePose() {
  if (!animationId && viewer) animationId = requestAnimationFrame(pose);
}

function showPoster() {
  viewer = null;
  pad.removeAttribute('tabindex');
  pad.removeAttribute('role');
  stage.classList.remove('has-model', 'dragging');
  toolbar.hidden = true;
}

async function loadPortrait() {
  // The rendered WebP also serves users without WebGL or JavaScript.
  try {
    if (!portrait.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' }))
      return;
    const [{ mountPortrait }] = await Promise.all([
      import('./portrait-view.js'),
      document.fonts.load('italic 800 59px "Barlow Condensed"').catch(() => []),
    ]);
    const url = new URL('../portrait/danieloza.glb', import.meta.url);
    viewer = await mountPortrait(portrait, url.href, showPoster);
    stage.classList.add('has-model');
    toolbar.hidden = false;
    pad.tabIndex = 0;
    pad.setAttribute('role', 'group');
    pad.setAttribute(
      'aria-label',
      english
        ? 'Use the arrow keys to rotate the portrait. Press Home to return to the front view.'
        : 'Obróć portret strzałkami. Klawisz Home przywraca widok z przodu.',
    );
    animatePose();
  } catch {
    showPoster();
  }
}

const help = toolbar.querySelector('.orbit-help');
const revealHint = help.innerHTML;
for (const button of toolbar.querySelectorAll('button')) {
  button.addEventListener('click', () => {
    const mode = button.dataset.mode;
    viewer?.mode(mode);
    if (mode === 'model') help.innerHTML = revealHint;
    else help.innerText = english ? 'Drag to rotate\nthe model.' : 'Przeciągnij,\nżeby obrócić model.';
    for (const choice of toolbar.querySelectorAll('button')) {
      choice.setAttribute('aria-pressed', String(choice === button));
    }
  });
}

pad.addEventListener('pointerdown', (event) => {
  if (!viewer || event.button !== 0 || drag) return;
  pad.setPointerCapture(event.pointerId);
  stroke(event);
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rotation, pitch };
  stage.classList.add('dragging');
  cursorX = 0;
  cursorY = 0;
});
pad.addEventListener('lostpointercapture', () => {
  drag = null;
  stage.classList.remove('dragging');
});
function stroke(event) {
  if (!viewer || motion.matches || scrollProgress > 0.04) return;
  const rect = portrait.getBoundingClientRect();
  const x = (event.clientX - rect.x) / rect.width;
  const y = (event.clientY - rect.y) / rect.height;
  if (x >= 0 && x <= 1 && y >= 0 && y <= 1) viewer.stroke(x, y);
}

scene.addEventListener('pointermove', (event) => {
  stroke(event);
  if (drag && drag.id === event.pointerId) {
    rotation = clamp(drag.rotation + (event.clientX - drag.x) * 0.0045, -0.38, 0.38);
    pitch = clamp(drag.pitch + (event.clientY - drag.y) * 0.003, -0.12, 0.12);
  } else if (!motion.matches && !drag && event.pointerType === 'mouse') {
    const rect = scene.getBoundingClientRect();
    cursorX = (2 * (event.clientX - rect.left)) / rect.width - 1;
    cursorY = (2 * (event.clientY - rect.top)) / rect.height - 1;
  }
  animatePose();
});
scene.addEventListener('pointerleave', () => {
  cursorX = 0;
  cursorY = 0;
  animatePose();
});
pad.addEventListener('keydown', (event) => {
  if (!viewer) return;
  switch (event.key) {
    case 'ArrowLeft':
      rotation = clamp(rotation - 0.1, -0.38, 0.38);
      break;
    case 'ArrowRight':
      rotation = clamp(rotation + 0.1, -0.38, 0.38);
      break;
    case 'ArrowUp':
      pitch = clamp(pitch - 0.05, -0.12, 0.12);
      break;
    case 'ArrowDown':
      pitch = clamp(pitch + 0.05, -0.12, 0.12);
      break;
    case 'Home':
      rotation = 0;
      pitch = 0;
      break;
    default:
      return;
  }
  event.preventDefault();
  cursorX = 0;
  cursorY = 0;
  animatePose();
});

function setChapter() {
  const index = chapters.findLastIndex(
    (section) => section.getBoundingClientRect().top <= innerHeight * 0.36,
  );
  const atBottom = innerHeight + scrollY >= root.scrollHeight - 3;
  const next = atBottom ? nav.at(-1) : nav[Math.max(0, index)];
  if (next === activeChapter) return;
  activeChapter?.removeAttribute('aria-current');
  next.setAttribute('aria-current', 'location');
  for (const link of languages) link.hash = next.hash === '#start' ? '' : next.hash;
  activeChapter = next;
}

function updateScroll() {
  scrollFrame = undefined;
  setChapter();
  if (moveEmblem) {
    const rect = emblem.getBoundingClientRect();
    const progress = (innerHeight - rect.top) / (innerHeight + rect.height);
    moveEmblem(motion.matches ? 0.43 : clamp(progress));
  }
  const top = header.offsetHeight - run.getBoundingClientRect().top;
  const distance = run.offsetHeight - intro.offsetHeight;
  const p = distance > 0 ? clamp(top / distance) : 0;
  if (p === 1 && scrollProgress === 1 && !resizing) return;
  resizing = false;
  const pull = 1 - (1 - portion(p, 0, 0.78)) ** 2;
  if (scrollProgress <= 0.04 && p > 0.04) viewer?.clearStroke();
  scrollProgress = p;
  const mobileView = mobile.matches;
  for (const element of intro.querySelectorAll('.hero-copy,.chapter-cue,.viewer-toolbar,.model-pad')) {
    if (element.inert !== p > 0.33) element.inert = p > 0.33;
  }
  intro.style.setProperty('--panel-scale', mix(1, mobileView ? 0.6 : 0.46, pull));
  intro.style.setProperty('--panel-radius', pull * 32 + 'px');
  intro.style.setProperty('--run-progress', p * 100 + '%');
  intro.style.setProperty('--dissolve', 1 - portion(p, 0.03, 0.34));
  intro.style.setProperty('--model-descent', (mobileView ? 72 : 10) * pull + 'px');
  intro.style.setProperty('--model-zoom', 1 + (mobileView ? 0.21 : 0.08) * pull);
  intro.style.setProperty('--sign', 1 - portion(p, 0.17, 0.9));
  intro.style.setProperty('--tape-x', -p * 0.37 * innerWidth + 'px');
  tracks[0].style.transform = 'translateX(' + -54 * p + 'vw)';
  tracks[1].style.transform = 'translateX(' + (-63 + 53 * p) + 'vw)';
  animatePose();
}

function scheduleScroll() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll);
}

function configureMotion() {
  root.classList.toggle('motion-on', !motion.matches);
  cursorX = cursorY = 0;
  if (motion.matches) viewer?.clearStroke();
  scheduleScroll();
}

configureMotion();
motion.addEventListener('change', configureMotion);
window.addEventListener('scroll', scheduleScroll, { passive: true });
window.addEventListener('resize', () => {
  resizing = true;
  scheduleScroll();
});
new ResizeObserver(drawOrbits).observe(document.querySelector('.orbital-plate'));
loadPortrait();

// The emblem's first render compiles shaders and builds reflection maps in one long task.
// Start it only once the page has stopped scrolling, so it never freezes a jump such as
// "Poznaj mnie" halfway through the hero.
const hasScrollEnd = 'onscrollend' in window;
let scrolling = false;
let lastScroll = -Infinity;
window.addEventListener(
  'scroll',
  () => {
    scrolling = true;
    lastScroll = performance.now();
  },
  { passive: true },
);
window.addEventListener('scrollend', () => (scrolling = false));
const idle = window.requestIdleCallback ?? ((task) => setTimeout(task, 50));
// Without scrollend, or if it never arrives, a quiet period stands in for it.
const scrollSettled = () => performance.now() - lastScroll > (hasScrollEnd && scrolling ? 1000 : 200);
function whenScrollSettles(task) {
  if (!scrollSettled()) return void setTimeout(() => whenScrollSettles(task), 100);
  idle(() => (scrollSettled() ? task() : whenScrollSettles(task)), { timeout: 300 });
}

const emblemObserver = new IntersectionObserver(
  (entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    emblemObserver.disconnect();
    whenScrollSettles(mountEmblemWhenSupported);
  },
  { rootMargin: '350px' },
);
emblemObserver.observe(emblem);

async function mountEmblemWhenSupported() {
  try {
    if (!emblem.getContext('webgl2', { alpha: true, antialias: true })) return;
    const { mountEmblem } = await import('./portrait-view.js');
    moveEmblem = mountEmblem(emblem);
    scheduleScroll();
  } catch {
    // The static brand mark remains available.
    emblem.parentElement.classList.remove('rendered');
  }
}

const reveals = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      entry.target.classList.remove('entering');
      reveals.unobserve(entry.target);
    }
  }
});
for (const item of document.querySelectorAll(
  '.folio-profile-intro,.expertise,.folio-project,.folio-demo,.folio-contact-main',
)) {
  if (item.getBoundingClientRect().top > innerHeight && !motion.matches) item.classList.add('entering');
  reveals.observe(item);
}
