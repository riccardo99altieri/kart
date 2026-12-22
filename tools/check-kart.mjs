// Controlla che il modello di un kart rispetti assets/SPECIFICHE-KART.md.
// Uso: node tools/check-kart.mjs [file.glb]        senza file: il Basico e la collezione
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DRIVERS, KARTS } from '../src/sim/roster.js';

const MAX_TRIS = { Scocca: 4500, Pilota: 2000, Ruota: 700, RuotaTassellata: 1100 };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const READ = { 5120: ['getInt8', 1], 5121: ['getUint8', 1], 5122: ['getInt16', 2], 5123: ['getUint16', 2], 5125: ['getUint32', 4], 5126: ['getFloat32', 4] };

function parse(file) {
  const buf = readFileSync(file);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const len = view.getUint32(12, true);
  const json = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
  const bin = 28 + len;
  const raw = (bufferView, offset, type, count, n) => {
    const bv = json.bufferViews[bufferView];
    const [fn, size] = READ[type];
    const stride = bv.byteStride ?? size * n;
    const out = [];
    for (let i = 0; i < count; i++) out.push(Array.from({ length: n }, (_, j) => view[fn](bin + (bv.byteOffset ?? 0) + offset + i * stride + j * size, true)));
    return out;
  };
  const accessor = (i) => {
    const a = json.accessors[i];
    const n = SIZES[a.type];
    const out = a.bufferView === undefined ? Array.from({ length: a.count }, () => Array(n).fill(0)) : raw(a.bufferView, a.byteOffset ?? 0, a.componentType, a.count, n);
    if (a.sparse) {
      const { count, indices, values } = a.sparse;
      const at = raw(indices.bufferView, indices.byteOffset ?? 0, indices.componentType, count, 1);
      raw(values.bufferView, values.byteOffset ?? 0, a.componentType, count, n).forEach((v, k) => { out[at[k][0]] = v; });
    }
    return out;
  };
  return { json, accessor, bytes: buf.length };
}

/** Restituisce { problems, info }: problems vuoto = modello conforme. */
export function checkKart(file) {
  const { json, accessor, bytes } = parse(file);
  const problems = [];
  const info = { kB: Math.round(bytes / 1024) };
  const want = (ok, text) => { if (!ok) problems.push(text); };
  want(bytes <= 1.5 * 1024 ** 2, `file da ${info.kB} kB, massimo 1536`);

  const names = json.materials?.map((m) => m.name).sort() ?? [];
  want(names.join() === 'Dettagli,Vernice', `materiali: ${names.join(', ') || 'nessuno'}`);
  want(json.images?.length === 1, `immagini: ${json.images?.length ?? 0}, deve essercene una`);
  want(!json.cameras && !json.extensions?.KHR_lights_punctual, 'contiene luci o telecamere');
  for (const m of json.materials ?? []) {
    const p = m.pbrMetallicRoughness ?? {};
    want(p.baseColorTexture, `${m.name}: manca la texture di colore`);
    want(!m.normalTexture && !p.metallicRoughnessTexture, `${m.name}: ha mappe in più`);
  }

  for (const [name, max] of Object.entries(MAX_TRIS)) {
    const node = json.nodes.find((n) => n.name === name);
    if (node?.mesh === undefined) { problems.push(`manca l'oggetto ${name}`); continue; }
    const still = (v, d) => !v || v.every((x, i) => Math.abs(x - d[i]) < 1e-4);
    want(still(node.translation, [0, 0, 0]) && still(node.scale, [1, 1, 1]) && still(node.rotation, [0, 0, 0, 1]), `${name}: trasformazioni non applicate`);
    const { primitives, extras } = json.meshes[node.mesh];
    let tris = 0;
    const pos = [], moved = [];
    for (const p of primitives) {
      tris += (p.indices === undefined ? json.accessors[p.attributes.POSITION].count : json.accessors[p.indices].count) / 3;
      const v = accessor(p.attributes.POSITION);
      pos.push(...v);
      if (p.targets) { const d = accessor(p.targets[0].POSITION); moved.push(...v.map((a, i) => a.map((x, j) => x + d[i][j]))); }
      want(p.attributes.TEXCOORD_0 !== undefined, `${name}: mancano le UV`);
      want(p.attributes.NORMAL !== undefined, `${name}: mancano le normali`);
      want(p.attributes.COLOR_0 === undefined, `${name}: ha colori per vertice`);
    }
    const range = (list, ax) => list.reduce(([a, b], v) => [Math.min(a, v[ax]), Math.max(b, v[ax])], [Infinity, -Infinity]);
    const box = [0, 1, 2].map((ax) => range(pos, ax).map((x) => +x.toFixed(3)));
    info[name] = { tris, box, mats: primitives.map((p) => json.materials[p.material]?.name) };
    want(tris <= max, `${name}: ${tris} triangoli, massimo ${max}`);

    const [x, y, z] = box;
    const near = (a, b, tol, what) => want(Math.abs(a - b) <= tol, `${name}: ${what} ${a}, atteso ${b}`);
    if (name === 'Scocca') {
      near(z[1], 1.25, 0.12, 'punta del muso'); near(z[0], -1.2, 0.12, 'coda');
      want(y[0] >= 0, `${name}: scende sotto terra (${y[0]})`);
      want(extras?.targetNames?.[0] === 'muso_stretto', `${name}: shape key ${extras?.targetNames ?? 'assente'}`);
      // nessun pezzo fermo deve invadere le ruote, assali esclusi
      const inWheel = pos.filter((v) => Math.abs(v[0]) > 0.62 && Math.abs(v[1] - 0.3) > 0.1 && [0.76, -0.7].some((a) => Math.hypot(v[1] - 0.3, v[2] - a) < 0.3));
      want(!inWheel.length, `${name}: ${inWheel.length} vertici dentro lo spazio delle ruote`);
      if (moved.length) {
        const back = pos.reduce((m, v, i) => (v[2] <= 0.25 ? Math.max(m, Math.hypot(...v.map((a, j) => a - moved[i][j]))) : m), 0);
        want(back < 0.005, `${name}: muso_stretto muove anche il retro di ${back.toFixed(3)}`);
        const tip = pos.map((v, i) => [v, moved[i]]).filter(([v]) => v[2] > z[1] - 0.12);
        const half = (k) => Math.max(...tip.map((t) => Math.abs(t[k][0])));
        info.punta = { larghezza: +(half(1) / half(0)).toFixed(2), allungo: +(range(moved, 2)[1] - z[1]).toFixed(3) };
        near(info.punta.larghezza, 0.5, 0.08, 'punta a muso stretto'); near(info.punta.allungo, 0.14, 0.03, 'allungo del muso');
      }
    } else if (name === 'Pilota') {
      near(y[1], 1.42, 0.1, 'cima del casco');
    } else {
      const r = Math.max(...pos.map((v) => Math.hypot(v[1], v[2])));
      near(+r.toFixed(3), name === 'Ruota' ? 1 : 1.15, 0.03, 'raggio');
      near(+(x[1] - x[0]).toFixed(3), 1, 0.08, 'larghezza');
    }
  }
  return { problems, info };
}

const MAX_COLLECTION = { Scocca: 4500, Pilota: 2800, Braccio: 250, Ruota: 950 };

/** La collezione (assets/collezione.glb): un pezzo per ogni voce di roster.js, tutti intercambiabili. */
export function checkCollection(file = 'assets/collezione.glb') {
  const { json, accessor, bytes } = parse(file);
  const problems = [];
  const info = { kB: Math.round(bytes / 1024) };
  const want = (ok, text) => { if (!ok) problems.push(text); };
  want(bytes <= 1.6 * 1024 ** 2, `file da ${info.kB} kB, massimo 1638`);
  want(json.materials?.map((m) => m.name).sort().join() === 'Dettagli,Vernice', 'materiali diversi da Vernice e Dettagli');
  want(json.images?.length === 1, `immagini: ${json.images?.length ?? 0}, deve essercene una`);
  const names = [
    ...KARTS.slice(1).flatMap(({ id }) => [`Scocca_${id}`, `Ruota_${id}`]),
    ...DRIVERS.slice(1).flatMap(({ id }) => [`Pilota_${id}`, `Braccio_${id}`]),
  ];
  for (const name of names) {
    const kind = name.split('_')[0];
    const node = json.nodes.find((n) => n.name === name);
    if (node?.mesh === undefined) { problems.push(`manca l'oggetto ${name}`); continue; }
    const { primitives, extras } = json.meshes[node.mesh];
    const tris = primitives.reduce((n, p) => n + json.accessors[p.indices].count / 3, 0);
    const pos = primitives.flatMap((p) => accessor(p.attributes.POSITION));
    const box = [0, 1, 2].map((ax) => pos.reduce(([a, b], v) => [Math.min(a, v[ax]), Math.max(b, v[ax])], [Infinity, -Infinity]).map((x) => +x.toFixed(3)));
    info[name] = { tris, box };
    want(tris <= MAX_COLLECTION[kind], `${name}: ${tris} triangoli, massimo ${MAX_COLLECTION[kind]}`);
    const [x, y, z] = box;
    if (kind === 'Scocca') {
      want(extras?.targetNames?.[0] === 'muso_stretto', `${name}: manca muso_stretto`);
      want(primitives.some((p) => json.materials[p.material].name === 'Vernice'), `${name}: niente prende il colore del giocatore`);
      want(y[0] >= 0 && z[0] > -1.35 && z[1] < 1.35 && Math.max(-x[0], x[1]) < 0.7, `${name}: fuori misura ${JSON.stringify(box)}`);
    } else if (kind === 'Pilota') {
      want(primitives.some((p) => json.materials[p.material].name === 'Vernice'), `${name}: niente prende il colore del giocatore`);
      want(y[1] > 1.25 && y[1] < 1.5, `${name}: alto ${y[1]}`);
    } else if (kind === 'Braccio') {
      want(Math.max(...box.flat().map(Math.abs)) < 0.35, `${name}: l'origine non è nella spalla`);
    } else {
      const r = Math.max(...pos.map((v) => Math.hypot(v[1], v[2])));
      want(Math.abs(r - 1) < 0.01 && x[0] >= -0.51 && x[1] <= 0.51, `${name}: raggio ${r.toFixed(3)}, larghezza ${x}`);
    }
  }
  return { problems, info };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv[2];
  for (const { problems, info } of only ? [checkKart(only)] : [checkKart('assets/kart-basico.glb'), checkCollection()]) {
    console.log(JSON.stringify(info, null, 1).replace(/\n\s{2,}/g, ' '));
    console.log(problems.length ? `\nDa correggere:\n- ${problems.join('\n- ')}` : '\nConforme alle specifiche.');
    if (problems.length) process.exitCode = 1;
  }
}
