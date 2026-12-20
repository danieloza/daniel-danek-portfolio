import { cpSync, mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { englishPage } from './english.mjs';

const root = process.cwd();
const polish = readFileSync(resolve(root, 'index.html'), 'utf8');
const pages = new Map([
  ['index.html', polish],
  ['en.html', englishPage(polish)],
  ['engineering.html', readFileSync(resolve(root, 'engineering.html'), 'utf8')],
]);
const html = [...pages.values()].join('\n');
const localPaths = [...html.matchAll(/(?:src|href)="\.\/([^"#?]+)(?:[^\"]*)?"/g)].map(match => match[1]);
localPaths.push('assets/js/portrait-view.js', 'assets/portrait/danieloza.glb');
for (const sponsor of ['redbull', 'ford', 'oracle']) localPaths.push(`assets/portrait/sponsors/${sponsor}.webp`);
for (const path of new Set(localPaths)) {
  if (!pages.has(path) && !existsSync(resolve(root, path))) throw new Error(`Missing public asset: ${path}`);
}
if (/[\u2013\u2014]/.test(html)) throw new Error('Use regular hyphens in visible copy.');
if (/Żabka|Orlen|Bitai/i.test(html)) throw new Error('Confidential client names must not be published.');
mkdirSync(resolve(root, 'dist'), { recursive: true });
for (const [page, content] of pages) writeFileSync(resolve(root, 'dist', page), content);
cpSync(resolve(root, 'assets'), resolve(root, 'dist/assets'), { recursive: true });
if (existsSync(resolve(root, 'THIRD_PARTY_NOTICES.md'))) cpSync(resolve(root, 'THIRD_PARTY_NOTICES.md'), resolve(root, 'dist/THIRD_PARTY_NOTICES.md'));
writeFileSync(resolve(root, 'dist/.nojekyll'), '');
console.log(`Static site staged in dist. Validated ${new Set(localPaths).size} referenced local assets.`);
