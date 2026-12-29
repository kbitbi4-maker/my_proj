/* ===================== ХРАНИЛИЩЕ ГЕРОЕВ ММО (server/store.js) ===================== */
// Герои шарда: node:sqlite (Node 22.5+, в 26 без флага), если модуль недоступен — JSON-файл рядом.
// API: storeOpen(file) -> {kind:'sqlite'|'json', file, get(id), put(hero), count(), close()}
// hero = {id, name, cls, x, y, hp (процент), lvl, data:{прогресс: уровень, опыт, статы, умения, экипировка,
// кошелёк, квесты, открытые сундуки}} — data хранится JSON-строкой в колонке data (sqlite) как есть (json)
'use strict';
const fs = require('fs');
const path = require('path');

function sqliteStore(file) {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE IF NOT EXISTS heroes (id TEXT PRIMARY KEY, name TEXT, cls TEXT, ' +
          'x REAL, y REAL, hp INTEGER, lvl INTEGER, upd INTEGER, data TEXT)');
  try { db.exec('ALTER TABLE heroes ADD COLUMN data TEXT'); } catch (e) { /* колонка уже есть */ }
  const getSt = db.prepare('SELECT id, name, cls, x, y, hp, lvl, data FROM heroes WHERE id = ?');
  const putSt = db.prepare('INSERT INTO heroes (id, name, cls, x, y, hp, lvl, upd, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT(id) DO UPDATE SET name = excluded.name, cls = excluded.cls, x = excluded.x, y = excluded.y, ' +
    'hp = excluded.hp, lvl = excluded.lvl, upd = excluded.upd, data = excluded.data');
  const cntSt = db.prepare('SELECT COUNT(*) AS c FROM heroes');
  return {
    kind: 'sqlite', file: file,
    get(id) {
      const r = getSt.get(String(id));
      if (!r) return null;
      const h = { id: r.id, name: r.name, cls: r.cls, x: r.x, y: r.y, hp: r.hp, lvl: r.lvl };
      if (r.data) { try { h.data = JSON.parse(r.data); } catch (e) { /* битый JSON — герой без прогресса */ } }
      return h;
    },
    put(h) {
      let d = null;
      if (h.data && typeof h.data === 'object') { try { d = JSON.stringify(h.data); } catch (e) { d = null; } }
      putSt.run(String(h.id), String(h.name || ''), String(h.cls || ''), +h.x || 0, +h.y || 0, h.hp | 0, h.lvl | 0, Date.now(), d);
    },
    count() { const r = cntSt.get(); return r ? r.c : 0; },
    close() { try { db.close(); } catch (e) { /* уже закрыта */ } }
  };
}

function jsonStore(file) {
  let data = {};
  const mem = file === ':memory:';
  try { if (!mem) data = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { data = {}; }
  function flush() {
    if (mem) return;
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data)); }
    catch (e) { /* диск недоступен — работаем в памяти */ }
  }
  return {
    kind: 'json', file: file,
    get(id) { const h = data[String(id)]; return h ? Object.assign({}, h) : null; },
    put(h) { data[String(h.id)] = Object.assign({}, h); flush(); },
    count() { return Object.keys(data).length; },
    close() { flush(); }
  };
}

function storeOpen(file) {
  if (file !== ':memory:') {
    try {
      if (require('node:sqlite') && require('node:sqlite').DatabaseSync) return sqliteStore(file);
    } catch (e) { /* sqlite недоступен — JSON-файл */ }
  }
  return jsonStore(file !== ':memory:' ? file.replace(/\.db$/, '.json') : ':memory:');
}

module.exports = { storeOpen: storeOpen };
