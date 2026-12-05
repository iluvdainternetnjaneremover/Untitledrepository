// node build.js --base <public URL of the dist folder>
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const i = process.argv.indexOf('--base');
const base = i > 0 ? process.argv[i + 1].replace(/\/$/, '') : '';
const source = `const SITEMAP = ${read('sitemap.json').trim()};\n${read('mia.js')}`;
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES5, module: ts.ModuleKind.None, downlevelIteration: true } }).outputText;
const version = read('mia.js').match(/VERSION = '([^']+)'/)[1];
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'mia.js'), code);
fs.writeFileSync(path.join(__dirname, 'dist', 'plugins.min.json'), JSON.stringify([{ id: 'pravda.mia', name: 'Marxists Internet Archive', site: 'https://www.marxists.org', lang: 'English', version, url: base ? `${base}/mia.js` : '', iconUrl: read('icon.txt').trim() }]));
console.log('Built MIA plugin ' + version + (base ? '' : ' (pass --base to make it installable)'));
