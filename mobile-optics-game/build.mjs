// Збирає гру в самодостатні HTML-файли (three.js і моделі вбудовано):
//   index.html        — повна версія;
//   index-public.html — публічна версія без реальних контактів і назви компанії
//                       (для посилання, що відкривається на iPhone; кооператив там іде через
//                       кімнату сторінки claude.ai замість WebRTC).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';

const template = readFileSync('src/template.html', 'utf8');
const PUBLIC_HTML = [
  ['<title>Мобільна Оптика — 3D гра</title>', '<title>Виїзна оптика — 3D гра</title>\n<meta name="claude:search" content="3D-гра про бусик виїзної оптики: їздиш містом і селами, запрошуєш перехожих на безкоштовну перевірку зору, підбираєш лінзи й оправи та доставляєш готові окуляри. Реалістичне керування з заносом, бруд і автомийка, день із планом доставок. Схоже на аркадний симулятор водіння й доставки.">'],
  ['<i></i>Мобільна оптика</div>', '<i></i>Виїзна оптика</div>'],
  ['<h1>МОБІЛЬНА ОПТИКА</h1><div class="sub">ПЕРША ВИЇЗНА ОПТИКА В УКРАЇНІ</div>', '<h1>ВИЇЗНА ОПТИКА</h1><div class="sub">3D-ГРА · ОКУЛЯРИ ПРЯМО НА ВАШІЙ ВУЛИЦІ</div>'],
  ['<span>1 · Приїдемо до вас</span><span>2 · Перевіримо зір</span><span>3 · Підберемо окуляри</span><span>4 · Виготовимо за 1 день</span><span>5 · Доставимо в руки</span>',
   '<span>1 · Їдемо до людей</span><span>2 · Перевіряємо зір</span><span>3 · Підбираємо окуляри</span><span>4 · Робимо за день</span><span>5 · Віддаємо в руки</span>'],
  ['<div id="netStatus"></div>', '<div id="netStatus"></div><div class="coop-note" id="coopNote">Щоб грати удвох, друга треба запросити до цієї сторінки (Share → додати людину за e-mail), і ви обидва маєте бути в акаунті claude.ai. Створи гру, надішли другу код — він вводить його й натискає «Приєднатися».</div>'],
];

for (const pub of [false, true]) {
  const out = await build({
    entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', charset: 'utf8',
    write: false, target: 'es2020', legalComments: 'none', loader: { '.glb': 'binary' },
    define: { __PUBLIC__: String(pub) },
  });
  const js = out.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
  let html = template;
  if (pub) for (const [a, b] of PUBLIC_HTML) { if (!html.includes(a)) throw new Error('немає в шаблоні: ' + a); html = html.replace(a, b); }
  html = html.replace('/*BUNDLE*/', () => js);
  const file = pub ? 'index-public.html' : 'index.html';
  writeFileSync(file, html);
  if (pub) { mkdirSync('site', { recursive: true }); writeFileSync('site/index.html', html); }   // папка для Cloudflare Pages
  console.log(file, (html.length / 1024).toFixed(0), 'KB');
}
