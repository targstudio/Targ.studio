// Gera dist/preview.html: um único arquivo com o app em modo demonstração (dados de exemplo).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const out = await build({ entryPoints: [root + 'public/js/app.js'], bundle: true, format: 'iife', write: false, minify: true, target: 'es2022' });
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync(root + 'public/css/app.css', 'utf8');
const logo = 'data:image/png;base64,' + readFileSync(root + 'public/img/logo-targ.png').toString('base64');
const html = `<title>Sistema TARG</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&display=swap">
<style>${css}</style>
<div id="root"></div>
<script>window.TARG_DEMO=true;window.TARG_LOGO=${JSON.stringify(logo)};</script>
<script>${js}</script>
`;
mkdirSync(root + 'dist', { recursive: true });
writeFileSync(root + 'dist/preview.html', html);
console.log('dist/preview.html', (html.length / 1024).toFixed(0) + ' KB');
