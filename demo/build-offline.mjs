// Run with node demo/build-offline.mjs and esbuild on PATH or ESBUILD_BINARY_PATH.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';

const page = new URL('../demo.html', import.meta.url);
const types = { '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' };

function image(src, base) {
  if (src.startsWith('data:')) return src;
  const file = new URL(src, base);
  const mime = types[extname(file.pathname)];
  if (!mime) throw new Error(`Unknown image type: ${src}`);
  return `data:${mime};base64,${readFileSync(file, 'base64')}`;
}

function stylesheet(_, href) {
  const file = new URL(href, page);
  const css = readFileSync(file, 'utf8').replace(/url\(\s*(['"]?)([^'")]+?)\1\s*\)/g,
    (_, quote, src) => `url("${image(src, file)}")`);
  return `<link rel="stylesheet" href="data:text/css;charset=utf-8;base64,${Buffer.from(css).toString('base64')}">`;
}

const bundle = execFileSync(process.env.ESBUILD_BINARY_PATH || 'esbuild', [
  'demo/deck.js', '--bundle', '--format=iife', '--target=es2020', '--minify', '--charset=utf8',
], { cwd: new URL('.', page), encoding: 'utf8' });

const launch = /<script\b[^>]*\bid="launch"[^>]*>[\s\S]*?<\/script>/;
const html = readFileSync(page, 'utf8');
if (!launch.test(html)) throw new Error('Missing #launch script in demo.html');
const offline = html
  .replace('<html ', '<html data-standalone ')
  .replace(/<link rel="stylesheet" href="([^"]+)"\s*\/?>/g, stylesheet)
  .replace(/(<img\b[^>]*\bsrc=")([^"]+)"/g, (_, prefix, src) => `${prefix}${image(src, page)}"`)
  .replace(/<button\b[^>]*\bdata-view="panels"[^>]*>[\s\S]*?<\/button>/, '')
  .replace(launch, () => `<script>${bundle}</script>`);
writeFileSync(new URL('battle-standalone.html', import.meta.url), offline);
