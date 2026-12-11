// Build: src/ -> dist/. Usage: node scripts/build.mjs [--register path/to/register.js] [--out dir]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import * as esbuild from 'esbuild';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const regPath = path.resolve(arg('register', 'src/register.js'));
const out = path.resolve(arg('out', 'dist'));
const reg = await import(pathToFileURL(regPath).href);
const { caSlot, socials, records } = await import(pathToFileURL(path.resolve('src/render.js')).href);

fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out + '/assets', { recursive: true });
const common = { bundle: true, minify: true, outdir: out + '/assets', entryNames: '[name]-[hash]', assetNames: 'fonts/[name]-[hash]', loader: { '.woff2': 'file' }, logLevel: 'warning', alias: { '@register': regPath }, target: 'es2020' };
const js = await esbuild.build({ ...common, entryPoints: { app: 'src/main.js' }, format: 'iife', metafile: true });
const css = await esbuild.build({ ...common, entryPoints: { site: 'src/main.css' }, metafile: true });
const pick = (m, ext) => Object.keys(m.metafile.outputs).find((k) => k.endsWith(ext) && !k.includes('/fonts/'));
const rel = (abs) => path.relative(out, path.resolve(abs)).split(path.sep).join('/');
const jsFile = rel(pick(js, '.js')), cssFile = rel(pick(css, '.css'));

// copy ONLY the stripped public assets (never brand/ or reference/)
const copyDir = (from, to) => { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) { const a = path.join(from, e.name), b = path.join(to, e.name); e.isDirectory() ? copyDir(a, b) : fs.copyFileSync(a, b); } };
copyDir('public', out);

const bg = /--c-bg:\s*(#[0-9a-f]{6})/i.exec(fs.readFileSync('src/tokens.css', 'utf8'))[1]; // theme-color comes from the tokens file
let html = fs.readFileSync('src/index.html', 'utf8').replace('{{BG}}', bg);
html = html.replace('<!--CSS-->', `<link rel="stylesheet" href="${cssFile}">`)
  .replace('<!--JS-->', `<script src="${jsFile}" defer></script>`)
  .replace('<!--CA_SLOT-->', caSlot(reg.register)).replace('<!--SOCIAL-->', socials(reg.register)).replace('<!--RECORDS-->', records(reg.register));
fs.writeFileSync(out + '/index.html', html);
console.log('built', path.relative(process.cwd(), out) || '.', '| css', cssFile, '| js', jsFile);
