import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { APP_VERSION } from './src/version.js';

// Põe a versão da app (src/version.js) no início do terminal de arranque que já vem no index.html
function appVersion() {
  return { name: 'app-version', transformIndexHtml: (html) => html.replace(/__APP_VERSION__/g, APP_VERSION) };
}

// Gera dist/sw.js com a lista de todos os ficheiros da app e uma versão que só muda quando a app muda.
function serviceWorker() {
  let outDir = 'dist';
  return {
    name: 'pipboy-service-worker',
    apply: 'build',
    configResolved(cfg) { outDir = cfg.build.outDir; },
    closeBundle() {
      const files = [];
      const walk = (dir) => {
        for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, f.name);
          if (f.isDirectory()) walk(full);
          else files.push(path.relative(outDir, full).split(path.sep).join('/'));
        }
      };
      walk(outDir);
      const precache = ['./', ...files.filter((f) => f !== 'sw.js' && !f.endsWith('.map') && !f.startsWith('icons/tempo/') && !f.startsWith('mascot/') && !f.startsWith('audio/') /* músicas da IronWave: cache própria (ironwave-musica) */ && f !== 'guia-steeldeck.pdf') /* o guia fica guardado no IndexedDB da estante */ /* miniaturas das notificações: só se descarregam quando chega uma */.sort()];
      // Versão = impressão digital do conteúdo da app (não a hora): a publicação de hora a hora das notícias reconstrói o site,
      // mas se o código não mudou o sw.js fica igual e o telemóvel não mostra "NOVA VERSÃO INSTALADA". As notícias (data/)
      // ficam de fora porque já são pedidas à rede primeiro; a lista de emissoras só conta quando muda de facto.
      const hash = crypto.createHash('sha256');
      for (const f of precache.filter((x) => x !== './' && !x.startsWith('data/'))) { hash.update(f); hash.update(fs.readFileSync(path.join(outDir, f))); }
      hash.update(fs.readFileSync('scripts/sw-template.js'));
      const version = hash.digest('hex').slice(0, 16);
      const sw = fs.readFileSync('scripts/sw-template.js', 'utf8')
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(precache, null, 1));
      fs.writeFileSync(path.join(outDir, 'sw.js'), sw);
      console.log(`sw.js: versão ${version}, ${precache.length} ficheiros na cache`);
    },
  };
}

// Copia a aplicação de rota a pé offline (ficheiro único) para dist/rota-offline.html: abre-se também sozinha
function standaloneRoute() {
  let outDir = 'dist';
  return {
    name: 'steeldeck-rota-offline', apply: 'build',
    configResolved(cfg) { outDir = cfg.build.outDir; },
    writeBundle() { fs.copyFileSync('src/map/rota-offline.html', path.join(outDir, 'rota-offline.html')); },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), appVersion(), standaloneRoute(), serviceWorker()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  build: {
    assetsInlineLimit: 100000,
    cssCodeSplit: false, // todo o CSS num só app.css (o artefacto do claude.ai junta-o à página; a página da PSP também o usa)
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      // duas páginas: a app (index.html) e a página da PSP (emu/psp.html, isolada para o motor PPSSPP ter threads)
      input: { index: path.resolve(__dirname, 'index.html'), psp: path.resolve(__dirname, 'emu/psp.html') },
      // app.js e app.css com nome fixo (o artefacto do claude.ai aponta para eles);
      // partes carregadas só quando precisas (hls.js) e a página da PSP ficam em assets/
      output: {
        entryFileNames: (c) => (c.name === 'index' ? 'app.js' : 'assets/[name]-[hash].js'), chunkFileNames: 'assets/[name]-[hash].js',
        // CSS fica app.css; imagens e outros com nome tirado do conteúdo (antes eram app.webp, app2.webp… numerados pela
        // ordem em que o build os acabava, que muda de vez para vez e fazia o telemóvel ver sempre uma "versão nova")
        assetFileNames: (a) => (/\.css$/i.test((a.names && a.names[0]) || a.name || '') ? 'app[extname]' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
});
