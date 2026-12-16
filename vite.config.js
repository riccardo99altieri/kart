import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

/** Scrive sw.js con l'elenco dei file pubblicati: dopo la prima apertura il gioco va anche senza rete. */
function offline() {
  return {
    name: 'offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const pub = readdirSync('public');
      const files = ['./', ...Object.keys(bundle).filter((f) => !f.endsWith('.woff')), ...pub].filter((f) => f !== 'index.html');
      const hash = createHash('sha1');
      for (const f of Object.values(bundle)) hash.update(f.fileName + String(f.code ?? f.source));
      for (const f of pub) hash.update(readFileSync(`public/${f}`));
      const source = readFileSync('src/sw.template.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 10))
        .replace('__FILES__', JSON.stringify([...new Set(files)]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** Impronta delle regole del gioco: nel Multiplayer si corre insieme solo con le stesse. */
function netVersion() {
  const hash = createHash('sha1');
  for (const dir of ['src/sim', 'src/net']) for (const f of readdirSync(dir).sort()) hash.update(f + readFileSync(`${dir}/${f}`, 'utf8').replaceAll('\r\n', '\n'));
  return hash.digest('hex').slice(0, 10);
}

export default defineConfig({
  define: { __NET_VERSION__: JSON.stringify(netVersion()) },
  base: './', // funziona anche dentro una sottocartella (es. GitHub Pages)
  build: { chunkSizeWarningLimit: 900 },
  plugins: [offline()],
});
