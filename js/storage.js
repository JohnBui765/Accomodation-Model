// storage.js: the only module that reads or writes saved data.
//
// Data lives in IndexedDB, in a database whose name starts with this app's
// prefix (so no other app on johnbui765.github.io can clash with it).
// One object store, "kv", holds a few records by key: "layout" and "settings".
// If the browser blocks storage (some private modes do), everything still works
// for the session, and status.ok tells the app to show a calm message.

import { PREFIX, VERSION } from './config.js';

const DB_NAME = PREFIX + 'db', STORE = 'kv';
const memory = new Map();                    // fallback when IndexedDB is blocked
export const status = {ok:true, persisted:false, reason:''};
let dbp = null;

function openDB(){
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!('indexedDB' in self)) return reject(new Error('This browser has no IndexedDB.'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);   // database version 1: one store
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB could not open.'));
    req.onblocked = () => reject(new Error('Another tab is upgrading the saved data. Close other tabs of this app.'));
  });
  return dbp;
}
function tx(mode, fn){
  return openDB().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode), store = t.objectStore(STORE), req = fn(store);
    t.oncomplete = () => resolve(req && req.result);
    t.onerror = t.onabort = () => reject(t.error || new Error('Saving failed.'));
  }));
}

// Start storage: open the database and ask the browser to keep it (not clear it when space runs low).
export async function initStorage(){
  try { await openDB(); }
  catch (e){ status.ok = false; status.reason = e.message; return status; }
  try { if (navigator.storage && navigator.storage.persist) status.persisted = await navigator.storage.persist(); } catch (e) { /* not supported: fine */ }
  return status;
}
export async function get(key){
  if (!status.ok) return memory.get(key);
  try { return await tx('readonly', s => s.get(key)); } catch (e){ status.ok = false; status.reason = e.message; return memory.get(key); }
}
export async function set(key, value){
  memory.set(key, value);
  if (!status.ok) return false;
  try { await tx('readwrite', s => s.put(value, key)); return true; } catch (e){ status.ok = false; status.reason = e.message; return false; }
}

// Everything saved, in one object, for the backup file.
export async function exportAll(){
  return {app:PREFIX.slice(0, -1), appVersion:VERSION, exportedAt:new Date().toISOString(), layout:await get('layout'), settings:await get('settings')};
}
