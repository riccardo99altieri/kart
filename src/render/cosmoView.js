import * as THREE from 'three';
import { FlatPaint, merge, part, toon } from './geo.js';
import { rampParts } from './rampView.js';
import { still } from './scenery.js';
import { cosmoLife } from './cosmoScene.js';

// Tema "cosmo" (Nello Spazio): una strada di materiale iridescente sospesa nel vuoto. Qui ci sono strada,
// giro della morte, sponde, buco nero, scorciatoia, turbo e rampe; tutto il resto è in cosmoScene.js.

export const COSMO_THEME = {
  sky: { top: '#030820', low: '#0b2450' },
  light: { sky: '#e4f2ff', ground: '#4a5fd8', hemi: 2, sun: '#fff6e6', power: 2.2, pos: [-60, 90, -45] },
  fog: [900, 3600],
  far: 6000,
};

const DEPTH = 1.4; // spessore della strada
const EDGE = 0.4; // il ciglio arriva fin dove il kart sta ancora su
const KIND = { road: 0, boost: 1, cut: 2, side: 3, under: 4, rail: 5 };

/** Superficie iridescente: ogni vertice porta metri lungo la strada, scarto laterale, mezza larghezza e tipo. */
class Glass {
  pos = [];
  nor = [];
  data = [];
  /** `a`, `b`, `c`, `d`: [x, y, z, s, lat]; `n`: normale. */
  quad(a, b, c, d, n, half, kind) {
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(n[0], n[1], n[2]);
      this.data.push(p[3], p[4], half, kind);
    }
  }
  /** Quadrilatero qualsiasi: la normale se la calcola. */
  face(a, b, c, d, half, kind) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    this.quad(a, b, c, d, n.map((q) => q / l), half, kind);
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aR', new THREE.Float32BufferAttribute(this.data, 4));
    return still(new THREE.Mesh(g, mat));
  }
}

/** Il colore dipende da dove si guarda, come una bolla di sapone; le lamelle a triangolo luccicano una per una. */
function glassMaterial(time, hole, opts = {}) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, ...opts,
    uniforms: { uT: time, uH: { value: new THREE.Vector3(hole?.x ?? 1e6, hole?.z ?? 1e6, hole?.r ?? 0) }, uHy: { value: hole?.y ?? 0 } },
    vertexShader: `attribute vec4 aR; varying vec4 vR; varying vec3 vW, vN;
      void main() { vR = aR; vN = normal; vec4 p = modelMatrix * vec4(position, 1.); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform float uT, uHy; uniform vec3 uH; varying vec4 vR; varying vec3 vW, vN;
      vec3 rainbow(float t) { return .5 + .5 * cos(6.28318 * (t + vec3(0., .33, .67))); }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float line(float d, float w) { float a = fwidth(d) + .0001; return 1. - smoothstep(w - a, w + a, abs(d)); }
      void main() {
        float s = vR.x, l = vR.y, h = vR.z, k = floor(vR.w + .5), rim = 0.;
        if (k < .5 || k == 4.) {
          float d = distance(vW.xz, uH.xy);
          if (abs(vW.y - uHy) < 6.) { if (d < uH.z) discard; rim = 1. - smoothstep(.35, .9, d - uH.z); }
        }
        vec3 V = normalize(cameraPosition - vW);
        float f = 1. - abs(dot(normalize(vN), V));
        float wash = f * .9 + .07 * sin(s * .07 + l * .25 + uT * .5) - uT * .035;
        vec3 c;
        if (k < 2.5) {
          vec2 g = vec2(l, s) / 2.5, i = floor(g), q = fract(g);
          float flip = mod(i.x + i.y, 2.), e = flip > .5 ? q.x - q.y : q.x + q.y - 1., r = hash(i + step(0., e) * .37);
          float far = clamp(1.6 - fwidth(g.y) * 3.5, 0., 1.);
          float t = s * .0085 + l * .028 + wash + (r - .5) * .16 * far;
          c = mix(vec3(.16, .18, .66), rainbow(t), .68);
          c = mix(c, vec3(1.), .04);
          // riflesso di striscio, giunti delle lamelle e qualche scintilla
          c += rainbow(t + .35) * pow(f, 4.) * .22;
          float seam = max(max(line(q.x - step(.5, q.x), .012), line(q.y - step(.5, q.y), .012)), line(e, .014));
          c = mix(c, vec3(1.), seam * .28 * far);
          c += vec3(1.) * pow(max(0., sin(uT * 1.7 + r * 60.)), 24.) * step(.72, r) * .5 * far;
          float a = h - abs(l);
          if (k < .5) {
            c = mix(c, vec3(1.), line(l, .16) * step(fract(s / 9.), .5) * .85);
            // ciglio: due file di luci che corrono, ben leggibili contro il vuoto
            float run = pow(.5 + .5 * cos(6.28318 * (s / 26. - uT * .9)), 6.);
            c = mix(c, mix(vec3(.10, .06, .34), rainbow(s * .02 - uT * .2), .35), 1. - smoothstep(1.25, 1.3, a));
            c = mix(c, mix(vec3(1.), rainbow(s * .03 - uT * .25), .35) * (.95 + .3 * run), 1. - smoothstep(.72, .77, a));
          } else if (k < 1.5) {
            // tutto turbo: frecce che corrono in avanti
            float ch = fract((s + abs(l) * .95 * min(1., 5. / h)) / 4.2 * -1. + uT * 2.4);
            vec3 hot = mix(vec3(1., .80, .10), vec3(1., .32, .12), smoothstep(.0, .5, ch));
            float aa = fwidth(s) / 4.2 + .02;
            float on = smoothstep(0., aa, ch) * (1. - smoothstep(.5, .5 + aa, ch));
            c = mix(mix(c * .55, vec3(.16, .07, .42), .55), hot, on);
            c = mix(c, vec3(1., .98, .85), 1. - smoothstep(.28, .34, a));
          } else {
            c = mix(c * .55, vec3(.30, .05, .50), .35);
            float ar = fract((s + abs(l) * .8) / 7. * -1. + uT * .8);
            c = mix(c, vec3(1., .86, .30), smoothstep(0., .03, ar) * (1. - smoothstep(.20, .23, ar)) * step(abs(l), h * .55) * .8);
            c = mix(c, vec3(1., .84, .25), 1. - smoothstep(.55, .6, a));
          }
        } else if (k < 3.5) { // fianco: l = 0 in alto, 1 in fondo
          c = mix(rainbow(s * .0085 + wash + .1), vec3(.10, .08, .40), .30 + .55 * l);
          c = mix(c, vec3(1.), (1. - smoothstep(.10, .14, l)) * .8);
        } else if (k < 4.5) { // pancia: coste luminose
          float rib = smoothstep(.75, .8, fract(s / 8.));
          c = mix(vec3(.09, .08, .32), rainbow(s * .0085 + l * .03 + wash), .30 + .45 * rib);
          c = mix(c, vec3(.75, .95, 1.), line(l, .35) * .8);
        } else { // sponda
          c = mix(rainbow(s * .03 - uT * .3 + l * .1), vec3(1.), .42);
          c *= .85 + .4 * pow(.5 + .5 * cos(6.28318 * (s / 18. - uT * 1.4)), 6.);
        }
        c = mix(c, vec3(1., .72, .25), rim);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
}

/** Una barra squadrata tra due sezioni: `P(i, lat, up)` dà il punto all'inizio (0) o alla fine (1). */
function bar(glass, P, l, u, w, h, s0, s1) {
  const c = [[l - w, u], [l + w, u], [l + w, u + h], [l - w, u + h]];
  for (let j = 0; j < 4; j++) {
    const [a, b] = [c[j], c[(j + 1) % 4]];
    glass.face([...P(0, ...a), s0, j], [...P(1, ...a), s1, j], [...P(1, ...b), s1, j + 1], [...P(0, ...b), s0, j + 1], 1, KIND.rail);
  }
}

function roadGlass(track, glass) {
  const { ds, startIdx, n } = track;
  const V = (s, l, dy = 0) => { const p = track.at(s, l); return [p.x, track.heightAt(s, l) + dy, p.z]; };
  const { from, to } = track.loop;
  const cap = (s, h) => glass.face([...V(s, -h), s, 0], [...V(s, h), s, 0], [...V(s, h, -DEPTH), s, 1], [...V(s, -h, -DEPTH), s, 1], h, KIND.side);
  for (let i = 0; i < n; i++) {
    const s0 = (i - startIdx) * ds, s1 = s0 + ds, m = track.wrapS(s0 + ds / 2);
    if (m > from && m < to) continue;
    const near = (s) => Math.abs(track.wrapS(s) - from) < 0.1 || Math.abs(track.wrapS(s) - to) < 0.1;
    const h0 = track.roadHalfAt(s0) + (near(s0) ? 0 : EDGE), h1 = track.roadHalfAt(s1) + (near(s1) ? 0 : EDGE);
    // qualche striscia per lato, così il disegno resta dritto anche in curva
    for (let j = 0; j < 4; j++) {
      const a = -1 + j / 2, b = a + 0.5;
      glass.face([...V(s0, a * h0), s0, a * h0], [...V(s1, a * h1), s1, a * h1], [...V(s1, b * h1), s1, b * h1], [...V(s0, b * h0), s0, b * h0], (h0 + h1) / 2, KIND.road);
    }
    for (const g of [-1, 1]) glass.face([...V(s0, g * h0), s0, 0], [...V(s1, g * h1), s1, 0], [...V(s1, g * h1, -DEPTH), s1, 1], [...V(s0, g * h0, -DEPTH), s0, 1], h0, KIND.side);
    glass.face([...V(s0, -h0, -DEPTH), s0, -h0], [...V(s1, -h1, -DEPTH), s1, -h1], [...V(s1, h1, -DEPTH), s1, h1], [...V(s0, h0, -DEPTH), s0, h0], h0, KIND.under);
    if (Math.abs(track.wrapS(s1) - from) < 0.1) cap(s1, h1);
    if (Math.abs(track.wrapS(s0) - to) < 0.1) cap(s0, h0);
  }
  // sponde: dove le tocca il kart, lì si vedono
  track.barriers.forEach((b, i) => {
    if (b.kind !== 'rail') return;
    const dx = b.b.x - b.a.x, dz = b.b.z - b.a.z, L = Math.hypot(dx, dz) || 1, rx = -dz / L, rz = dx / L;
    const P = (e, l, u) => { const q = e ? b.b : b.a; return [q.x + rx * l, (e ? b.y1 : b.y0) + u, q.z + rz * l]; };
    bar(glass, P, 0, 0.34, 0.1, 0.3, b.s, b.s + L);
    bar(glass, P, 0, 0.98, 0.16, 0.42, b.s, b.s + L);
    if (i & 1) return;
    const Q = (e, l, u) => [b.a.x + rx * l + (dx / L) * 0.3 * e, b.y0 + u, b.a.z + rz * l + (dz / L) * 0.3 * e];
    bar(glass, Q, 0, -0.3, 0.09, 1.4, b.s, b.s);
  });
}

function loopGlass(track, glass) {
  const L = track.loop, N = 96, w = L.half;
  const at = (i, l, up) => { const p = L.at((L.len * i) / N, l, up); return [p.x, p.y, p.z]; };
  for (let i = 0; i < N; i++) {
    const s0 = (L.len * i) / N, s1 = (L.len * (i + 1)) / N, n = L.at((s0 + s1) / 2).n;
    glass.quad([...at(i, -w, 0), s0, -w], [...at(i + 1, -w, 0), s1, -w], [...at(i + 1, w, 0), s1, w], [...at(i, w, 0), s0, w], n, w, KIND.boost);
    glass.quad([...at(i, -w, -0.9), s0, -w], [...at(i + 1, -w, -0.9), s1, -w], [...at(i + 1, w, -0.9), s1, w], [...at(i, w, -0.9), s0, w], n.map((q) => -q), w, KIND.under);
    const P = (e, l, u) => at(i + e, l, u);
    for (const g of [-1, 1]) {
      glass.face([...at(i, g * w, 0), s0, 0], [...at(i + 1, g * w, 0), s1, 0], [...at(i + 1, g * w, -0.9), s1, 1], [...at(i, g * w, -0.9), s0, 1], w, KIND.side);
      bar(glass, P, g * w, 0.34, 0.1, 0.3, s0, s1);
      bar(glass, P, g * w, 0.98, 0.16, 0.42, s0, s1);
      if (i % 3 === 0) bar(glass, (e, l, u) => at(i + e * 0.25, l, u), g * w, -0.3, 0.09, 1.4, s0, s0);
    }
  }
}

function cutGlass(track, glass) {
  const c = track.cut.pts, h = track.cutHalf, m = c.length - 1, ds = track.cut.length / m;
  const V = (o, l, dy = 0) => [o.x - Math.cos(o.a) * l, o.y + dy, o.z + Math.sin(o.a) * l];
  for (let i = 0; i < m; i++) {
    const p = c[i], q = c[i + 1], s0 = i * ds, s1 = s0 + ds;
    glass.face([...V(p, -h), s0, -h], [...V(q, -h), s1, -h], [...V(q, h), s1, h], [...V(p, h), s0, h], h, KIND.cut);
    glass.face([...V(p, -h, -1), s0, -h], [...V(q, -h, -1), s1, -h], [...V(q, h, -1), s1, h], [...V(p, h, -1), s0, h], h, KIND.under);
    for (const g of [-1, 1]) glass.face([...V(p, g * h), s0, 0], [...V(q, g * h), s1, 0], [...V(q, g * h, -1), s1, 1], [...V(p, g * h, -1), s0, 1], h, KIND.side);
  }
  for (const [o, s] of [[c[0], 0], [c[m], m * ds]]) glass.face([...V(o, -h), s, 0], [...V(o, h), s, 0], [...V(o, h, -1), s, 1], [...V(o, -h, -1), s, 1], h, KIND.side);
}

/** O1: l'imbuto nero sotto al buco, e il gas che gira attorno e ci cade dentro. */
function blackHoleView(track, o, time) {
  const g = new THREE.Group(), y = track.heightAt(o.s, o.lat), slope = track.roadFrame(o.s);
  const swirl = (geo, key, opts, body) => {
    const m = still(new THREE.Mesh(geo, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, ...opts, uniforms: { uT: time },
      vertexShader: 'varying vec3 q; void main() { q = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float uT; varying vec3 q; void main() { ${body}\n#include <colorspace_fragment>\n}`,
    })));
    g.add(m);
    return m;
  };
  // imbuto: da largo quanto il buco a una punta, 11 metri sotto
  const pts = Array.from({ length: 13 }, (_, i) => { const u = i / 12; return new THREE.Vector2(o.r * (1 - u) ** 1.7 + 0.12, -11 * u); });
  swirl(new THREE.LatheGeometry(pts, 40), 'imbuto', {}, `
    float d = -q.y / 11., a = atan(q.z, q.x), w = .5 + .5 * sin(a * 3. + d * 26. - uT * 7.);
    vec3 c = mix(vec3(1., .62, .18), vec3(.55, .12, .95), smoothstep(0., .3, d));
    gl_FragColor = vec4(mix(vec3(.02, .0, .06), c, pow(w, 3.) * exp(-d * 5.) * 1.1), 1.);`);
  // il disco sulla strada: braccia di luce che girano verso il centro
  const disc = swirl(new THREE.RingGeometry(o.r, o.r + 2.6, 60, 1).rotateX(-Math.PI / 2), 'disco', { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -24 }, `
    float r = (length(q.xz) - ${o.r.toFixed(2)}) / 2.6, a = atan(q.z, q.x), w = .5 + .5 * sin(a * 4. - r * 6. - uT * 5.);
    vec3 c = mix(vec3(1., .78, .30), vec3(.75, .20, 1.), r);
    gl_FragColor = vec4(c, (1. - r) * (.25 + .75 * w * w));`);
  disc.rotation.set(-slope.slope, slope.a, 0, 'YXZ');
  disc.position.y = 0.05;
  g.position.set(o.x, y, o.z);
  return g;
}

export function buildCosmoView(track) {
  const group = new THREE.Group(), time = { value: 0 }, hole = track.holes[0];
  const holeAt = { x: hole.x, y: track.heightAt(hole.s, hole.lat), z: hole.z, r: hole.r };

  const glass = new Glass();
  roadGlass(track, glass);
  loopGlass(track, glass);
  cutGlass(track, glass);
  group.add(glass.mesh(glassMaterial(time, holeAt)), blackHoleView(track, hole, time));

  // turbo: lo stesso materiale del giro della morte, una spanna sopra la strada
  const pads = new Glass(), up = (s, l) => { const p = track.at(s, l); return [p.x, track.heightAt(s, l) + 0.04, p.z]; };
  for (const p of track.pads) for (let i = 0; i < 4; i++) {
    const h = p.half + 0.35, a = p.s - p.len / 2 + (p.len * i) / 4, b = a + p.len / 4;
    pads.face([...up(a, p.lat - h), a - p.s, -h], [...up(b, p.lat - h), b - p.s, -h], [...up(b, p.lat + h), b - p.s, h], [...up(a, p.lat + h), a - p.s, h], h, KIND.boost);
  }
  group.add(pads.mesh(glassMaterial(time, null, { polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -30 })));

  // traguardo a scacchi
  const flag = new FlatPaint();
  for (let r = 0; r < 3; r++) for (let c = 0; c < 20; c++) {
    const w = track.road / 10, l = -track.road + c * w, s = r - 1.5;
    flag.quad(up(s, l), up(s + 1, l), up(s + 1, l + w), up(s, l + w), (r + c) & 1 ? '#1b1450' : '#ffffff');
  }
  group.add(still(new THREE.Mesh(flag.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -30 }))));

  // rampe: gialle quelle di tutti, rosa quelle che portano nel vuoto
  const solid = track.ramps.flatMap((r) => {
    const dare = r.human || r.cut !== undefined;
    return rampParts(track, r, { color: dare ? '#ff4fa3' : '#ffd21f', accent: dare ? '#fff3b0' : '#ff5a1f', stripes: 2 * Math.max(2, Math.round(r.half / 2.2)) + 1 });
  });
  group.add(new THREE.Mesh(merge(solid), toon({ side: THREE.DoubleSide })));

  // stelle a punta di freccia: indicano dove ci si butta per atterrare sul nastro
  const c0 = track.cut.pts[0], hint = new THREE.Group(), arrow = merge([-1, 1].map((g) => part(new THREE.BoxGeometry(0.5, 0.5, 2.6), '#ffe14d', { p: [g * 0.82, 0, -0.75], r: [0, g * -0.75, 0] })));
  const lip = track.locate(c0.x, c0.z), e = track.at(lip.s, Math.sign(lip.lat) * track.road), ey = track.heightAt(lip.s);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true }), arrows = [0.1, 0.32, 0.54, 0.76].map((f) => {
    const m = new THREE.Mesh(arrow, mat), y = (q) => ey + 2.4 - q * q * (ey - c0.y - 0.6);
    m.position.set(e.x + (c0.x - e.x) * f, y(f), e.z + (c0.z - e.z) * f);
    m.lookAt(e.x + (c0.x - e.x) * (f + 0.1), y(f + 0.1), e.z + (c0.z - e.z) * (f + 0.1));
    hint.add(m);
    return [m, f];
  });
  group.add(hint);

  const life = cosmoLife(track, time);
  group.add(...life.children);
  group.userData.update = (dt, eye) => {
    life.userData.update(dt, eye);
    for (const [m, f] of arrows) m.scale.setScalar(0.85 + 0.35 * Math.max(0, Math.sin(time.value * 5 - f * 8)));
  };
  return group;
}
