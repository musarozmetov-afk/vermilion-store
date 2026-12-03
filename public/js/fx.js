import { $, $$ } from './core.js';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2,.8,.2,1)';

const watcher = new IntersectionObserver((entries) => {
  let n = 0;
  for (const e of entries) if (e.isIntersecting) {
    e.target.style.setProperty('--delay', `${Math.min(n++, 7) * 70}ms`);
    e.target.classList.add('in');
    watcher.unobserve(e.target);
  }
}, { rootMargin: '0px 0px -8% 0px' });
export const reveal = (root = document) => $$('.reveal:not(.in)', root).forEach(el => watcher.observe(el));

/** Картинка летит по дуге в значок избранного или корзины. */
export function flyTo(fromImg, targetName) {
  const target = $$(`[data-target="${targetName}"]`).find(el => el.offsetParent !== null);
  if (!fromImg || !target) return;
  const bump = () => target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35) rotate(-8deg)' }, { transform: 'scale(1)' }], { duration: 420, easing: EASE });
  if (calm()) return bump();
  const a = fromImg.getBoundingClientRect(), b = target.getBoundingClientRect();
  const ghost = document.createElement('img');
  ghost.src = fromImg.currentSrc || fromImg.src;
  ghost.className = 'ghost';
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.append(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2), end = 26 / a.width;
  const frames = Array.from({ length: 21 }, (_, i) => {
    const k = i / 20, lift = Math.sin(Math.PI * k) * -140;
    return { transform: `translate(${dx * k}px, ${dy * k * k + lift * (1 - k * 0.4)}px) scale(${1 + (end - 1) * Math.pow(k, 0.7)}) rotate(${k * 24}deg)`, opacity: k > 0.92 ? 0.4 : 1 };
  });
  ghost.animate(frames, { duration: 850, easing: 'cubic-bezier(.45,.05,.4,1)' }).finished.then(() => { ghost.remove(); bump(); }, () => ghost.remove());
}

export function burst(el) {
  if (calm()) return;
  const r = el.getBoundingClientRect();
  ['var(--red)', 'var(--green)', 'var(--blue)', 'var(--red)', 'var(--green)', 'var(--blue)', 'var(--red)', 'var(--blue)'].forEach((color, i) => {
    const bit = document.createElement('i'), a = (i / 8) * Math.PI * 2;
    bit.className = 'bit';
    Object.assign(bit.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px`, background: color });
    document.body.append(bit);
    bit.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * 42}px, ${Math.sin(a) * 42}px) rotate(180deg) scale(.2)`, opacity: 0 }], { duration: 600, easing: EASE }).onfinish = () => bit.remove();
  });
}

/** У каждой категории своя анимация появления на странице товара. */
const ENTRANCES = {
  outerwear: [{ transform: 'perspective(1200px) rotateY(-75deg) translateX(-12%)', opacity: 0 }, { transform: 'perspective(1200px) rotateY(12deg)', opacity: 1, offset: 0.7 }, { transform: 'none' }],
  coats: [{ transform: 'scale(.62) translateY(8%)', opacity: 0 }, { transform: 'scale(1.07) rotate(1.4deg)', opacity: 1, offset: 0.62 }, { transform: 'scale(.99) rotate(-.8deg)', offset: 0.82 }, { transform: 'none' }],
  knit: [{ clipPath: 'inset(48% 0 48% 0)', transform: 'scaleX(1.08)' }, { clipPath: 'inset(0 0 0 0)', transform: 'scaleX(.98)', offset: 0.75 }, { clipPath: 'inset(0 0 0 0)', transform: 'none' }],
  dresses: [{ clipPath: 'inset(0 50% 0 50%)', transform: 'skewY(4deg) scale(1.1)' }, { clipPath: 'inset(0 0 0 0)', transform: 'skewY(-1deg)', offset: 0.75 }, { clipPath: 'inset(0 0 0 0)', transform: 'none' }],
  tailoring: [{ clipPath: 'polygon(0 0,0 0,0 100%,0 100%)' }, { clipPath: 'polygon(0 0,100% 0,72% 100%,0 100%)', offset: 0.6 }, { clipPath: 'polygon(0 0,100% 0,100% 100%,0 100%)' }],
  bags: [{ transform: 'translateY(-70%) rotate(-9deg)', opacity: 0 }, { transform: 'translateY(3%) rotate(3deg)', opacity: 1, offset: 0.6 }, { transform: 'translateY(-2%) rotate(-1deg)', offset: 0.8 }, { transform: 'none' }],
  shoes: [{ transform: 'translateX(-65%) rotate(-14deg)', opacity: 0 }, { transform: 'translateX(5%) rotate(3deg)', opacity: 1, offset: 0.65 }, { transform: 'none' }],
  accessories: [{ transform: 'rotate(-180deg) scale(.2)', opacity: 0 }, { transform: 'rotate(8deg) scale(1.05)', opacity: 1, offset: 0.75 }, { transform: 'none' }],
};
export const enter = (el, category) => { if (!calm()) el.animate(ENTRANCES[category] || ENTRANCES.coats, { duration: 1100, easing: EASE }); };

/** Объёмный просмотр: три ракурса на гранях призмы, крутится пальцем или мышью. */
export function viewer(root, signal) {
  const stage = $('.prism-stage', root), prism = $('.prism', root), faces = $$('.face', prism), thumbs = $$('[data-view]', root);
  let angle = 0, start = null, moved = 0, zoomed = false, frame = 0;
  const size = () => { stage.style.setProperty('--depth', `${stage.clientWidth / (2 * Math.tan(Math.PI / 3))}px`); };
  const current = () => ((Math.round(-angle / 120) % 3) + 3) % 3;
  const paint = () => {
    prism.style.transform = `translateZ(calc(var(--depth) * -1)) rotateY(${angle}deg)`;
    stage.style.setProperty('--shine', `${(((angle % 120) + 120) % 120) / 1.2}%`);
    thumbs.forEach((b, i) => b.setAttribute('aria-pressed', i === current()));
    faces.forEach((f, i) => { f.style.visibility = Math.cos((angle + i * 120) * Math.PI / 180) < -0.2 ? 'hidden' : 'visible'; });
  };
  const unzoom = () => { zoomed = false; stage.classList.remove('zoomed'); faces.forEach(f => { f.firstElementChild.style.transform = ''; }); };
  const goTo = (a) => { unzoom(); angle = a; stage.classList.remove('dragging'); paint(); };
  const step = (d) => goTo(Math.round(angle / 120) * 120 - d * 120);
  const focus = (e) => {
    const r = stage.getBoundingClientRect();
    const x = Math.max(-0.5, Math.min(0.5, (e.clientX - r.left) / r.width - 0.5)), y = Math.max(-0.5, Math.min(0.5, (e.clientY - r.top) / r.height - 0.5));
    faces[current()].firstElementChild.style.transform = `translate(${-x * 110}%, ${-y * 110}%) scale(2.2)`;
  };
  const toggle = (e) => {
    if (zoomed) return unzoom();
    zoomed = true; stage.classList.add('zoomed'); focus(e);
  };
  const on = (el, type, fn, opts) => el.addEventListener(type, fn, { signal, ...opts });
  on(stage, 'pointerdown', e => { if (e.button) return; cancelAnimationFrame(frame); start = { x: e.clientX, a: angle }; moved = 0; stage.setPointerCapture(e.pointerId); });
  on(stage, 'pointermove', e => {
    if (zoomed) return focus(e);
    if (!start) return;
    moved = Math.max(moved, Math.abs(e.clientX - start.x));
    if (moved > 6) { stage.classList.add('dragging'); angle = start.a + (e.clientX - start.x) * 0.45; paint(); }
  });
  on(stage, 'pointerup', e => { if (!start) return; const drag = angle - start.a; start = null; if (moved <= 6) return toggle(e); goTo((Math.abs(drag) > 25 ? Math.round((angle + Math.sign(drag) * 35) / 120) : Math.round(angle / 120)) * 120); });
  on(stage, 'pointercancel', () => { start = null; goTo(Math.round(angle / 120) * 120); });
  on(stage, 'keydown', e => {
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'Enter') { const r = stage.getBoundingClientRect(); toggle({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); }
  });
  $$('[data-step]', root).forEach(b => on(b, 'click', () => step(Number(b.dataset.step))));
  on($('[data-zoom]', root), 'click', () => { const r = stage.getBoundingClientRect(); toggle({ clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.4 }); });
  thumbs.forEach((b, i) => on(b, 'click', () => goTo(-i * 120)));
  on(window, 'resize', size);
  size(); paint();
  // Короткий «разворот» при открытии, чтобы было понятно: вещь можно крутить.
  if (!calm()) {
    const t0 = performance.now() + 900;
    const wiggle = (now) => {
      const k = (now - t0) / 1100;
      if (k >= 1) { angle = 0; stage.classList.remove('dragging'); return paint(); }
      if (k > 0) { stage.classList.add('dragging'); angle = Math.sin(k * Math.PI * 2) * 22 * (1 - k); paint(); }
      frame = requestAnimationFrame(wiggle);
    };
    frame = requestAnimationFrame(wiggle);
    signal.addEventListener('abort', () => cancelAnimationFrame(frame));
  }
}

const VERT = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0,1);}';
const FRAG = `precision mediump float;varying vec2 v;uniform sampler2D a,b;uniform float t,mix_;uniform vec2 m;
void main(){
 float hem=smoothstep(.35,1.,v.y);
 vec2 w=vec2(sin(v.y*11.+t*2.1)*.008+sin(v.y*23.-t*3.)*.003, sin(v.x*9.+t*1.7)*.005)*hem;
 vec2 d=v-m; float r=length(d); w+=d*sin(r*42.-t*6.)*.018*smoothstep(.3,0.,r);
 float edge=mix_*1.5-.25+sin(v.y*14.+t*3.)*.06;
 float k=smoothstep(edge+.12,edge-.12,v.x);
 float fold=sin(mix_*3.14159)*.07;
 vec2 base=(v-.5)*.96+.5+w;
 vec4 A=texture2D(a,base+vec2(fold*k,0.)), B=texture2D(b,base-vec2(fold*(1.-k),0.));
 float line=smoothstep(.025,0.,abs(v.x-edge))*step(.001,mix_)*step(mix_,.999);
 vec3 c=mix(A.rgb,B.rgb,k);
 c=mix(c,.5+.5*cos(6.28*(v.y+t*.2+vec3(0.,.33,.66))),line*.85);
 gl_FragColor=vec4(c,1.);}`;

/** Главный экран: ткань колышется, фото сменяют друг друга волной. */
export function fabric(box, sources, signal, onChange) {
  const canvas = $('canvas', box), fallback = $('img', box);
  let index = 0, next = 0, from = 0, timer = 0, raf = 0, visible = true, mouse = [-1, -1];
  const gl = !calm() && canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
  const images = sources.map(src => Object.assign(new Image(), { src }));
  let go = (i) => { index = i; fallback.src = sources[i]; fallback.animate([{ opacity: 0, transform: 'scale(1.08)' }, { opacity: 1, transform: 'none' }], { duration: calm() ? 1 : 800, easing: EASE }); onChange(i); };
  const schedule = () => { clearTimeout(timer); if (!calm()) timer = setTimeout(() => go((index + 1) % sources.length), 6000); };
  signal.addEventListener('abort', () => { clearTimeout(timer); cancelAnimationFrame(raf); gl?.getExtension('WEBGL_lose_context')?.loseContext(); });
  const api = { show: (i) => { if (i !== index) go(i); schedule(); } };
  schedule();
  const plain = go;
  go = (i) => { plain(i); schedule(); };
  if (!gl) return api;

  Promise.all(images.map(i => i.decode())).then(() => {
    if (signal.aborted) return;
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const textures = images.map(img => {
      const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      return tx;
    });
    const U = Object.fromEntries(['a', 'b', 't', 'mix_', 'm'].map(n => [n, gl.getUniformLocation(prog, n)]));
    gl.uniform1i(U.a, 0); gl.uniform1i(U.b, 1);
    canvas.width = images[0].naturalWidth * 0.85; canvas.height = images[0].naturalHeight * 0.85;
    gl.viewport(0, 0, canvas.width, canvas.height);
    const draw = (now) => {
      raf = requestAnimationFrame(draw);
      if (!visible || document.hidden) return;
      let k = 0;
      if (from) { k = Math.min(1, (now - from) / 1300); if (k === 1) { index = next; from = 0; k = 0; } }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures[index]);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures[next]);
      gl.uniform1f(U.t, now / 1000); gl.uniform1f(U.mix_, k * k * (3 - 2 * k)); gl.uniform2f(U.m, ...mouse);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    next = index;
    go = (i) => { if (from) index = next; next = i; from = performance.now(); onChange(i); schedule(); };
    raf = requestAnimationFrame(draw);
    box.classList.add('live');
    box.addEventListener('pointermove', e => { const r = box.getBoundingClientRect(); mouse = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }, { signal });
    box.addEventListener('pointerleave', () => { mouse = [-1, -1]; }, { signal });
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(box); signal.addEventListener('abort', () => io.disconnect());
  }).catch(() => {});
  return api;
}

/** Параллакс и «прокрутка со смыслом». Считается только во время скролла. */
export function scrollFx(root, signal) {
  if (calm()) return;
  const layers = $$('[data-speed]', root), grow = $$('[data-grow]', root);
  let queued = false;
  const update = () => {
    queued = false;
    const h = innerHeight;
    for (const el of layers) { const r = el.parentElement.getBoundingClientRect(); if (r.bottom > 0 && r.top < h) el.style.translate = `0 ${(r.top + r.height / 2 - h / 2) * Number(el.dataset.speed)}px`; }
    for (const el of grow) { const r = el.getBoundingClientRect(); el.style.setProperty('--grow', Math.max(0, Math.min(1, (h - r.top) / (h * 0.9))).toFixed(3)); }
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true, signal });
  addEventListener('resize', queue, { signal });
  update();
}

export function tilt() {
  if (!matchMedia('(hover:hover)').matches) return;
  let last = null;
  document.addEventListener('pointermove', e => {
    const card = e.target.closest?.('[data-tilt]');
    if (last && last !== card) { last.style.removeProperty('--rx'); last.style.removeProperty('--ry'); }
    last = card;
    if (!card || calm()) return;
    const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    card.style.setProperty('--ry', `${(x - 0.5) * 9}deg`); card.style.setProperty('--rx', `${(0.5 - y) * 7}deg`);
    card.style.setProperty('--gx', `${x * 100}%`); card.style.setProperty('--gy', `${y * 100}%`);
    const alt = card.querySelector('img[data-src]');
    if (alt) { alt.src = alt.dataset.src; alt.removeAttribute('data-src'); }
  }, { passive: true });
}
