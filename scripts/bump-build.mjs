// Sobe o número da atualização em src/version.js (ou fixa-o: node scripts/bump-build.mjs 140) e mostra a versão resultante.
import fs from 'fs';
import { versionOf } from '../src/version.js';
const f = new URL('../src/version.js', import.meta.url);
const src = fs.readFileSync(f, 'utf8');
const cur = Number(/BUILD = (\d+)/.exec(src)[1]);
const next = process.argv[2] ? Number(process.argv[2]) : cur + 1;
fs.writeFileSync(f, src.replace(/BUILD = \d+/, `BUILD = ${next}`));
console.log(`BUILD ${cur} → ${next} (${versionOf(next)})`);
