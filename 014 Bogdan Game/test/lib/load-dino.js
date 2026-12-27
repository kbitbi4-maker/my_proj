/*
 * Загрузчик скриптов «ДИНО» для автотестов: читает dino/index.html и отдаёт тексты
 * подключённых <script src="..."> в том же порядке (как их исполняет браузер).
 * Так тесты не зависят от разбиения игры на файлы.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const DINO_DIR = path.join(__dirname, '..', '..', 'dino');

function dinoScripts() {
  const html = fs.readFileSync(path.join(DINO_DIR, 'index.html'), 'utf8');
  const out = [];
  const re = /<script\s+src="([^"]+)"><\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    out.push({ file: m[1], code: fs.readFileSync(path.join(DINO_DIR, m[1]), 'utf8') });
  }
  if (!out.length) throw new Error('Не найдены <script src> в dino/index.html');
  return out;
}

// Исполнить все скрипты «ДИНО» в песочнице (как классические <script> в одном окне)
function runDino(vm, sandbox) {
  for (const s of dinoScripts()) vm.runInContext(s.code, sandbox, { filename: s.file });
}

module.exports = { dinoScripts, runDino };
