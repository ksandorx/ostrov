import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';

const source = readFileSync('src/saves.js', 'utf8').split('  function saveGame()')[0];
const storage = new Map();
const raw = JSON.stringify({v: 1, savedAt: 123, depth: 8, S: {eq: {}, level: 11, hname: 'Кирилл', name: 'Кирилл'.repeat(1000)}});
async function launch(slot) {
  const localStorage = {getItem() { throw Error('Unavailable'); }, setItem() { throw Error('Unavailable'); }};
  const window = {vkBridge: {async send(method, params) {
    if (method === 'VKWebAppStorageGet') {
      return {keys: params.keys.map(key => ({key, value: storage.get(key) || ''}))};
    }
    if (method === 'VKWebAppStorageSet') storage.set(params.key, params.value);
    return {result: true};
  }}};
  const context = {window, localStorage, location: {search: '?vk_app_id=54884719' + (slot ? '&ostrov_character=' + slot : ''), hash: ''},
    btoa, atob, setTimeout, clearTimeout, setInterval() {}};
  runInNewContext(source, context);
  await new Promise(resolve => context.restoreCloudProgress(resolve));
  return context;
}

const first = await launch();
first.backupCloudProgress(first.SAVE_KEY, raw);
await first.cloudJob;
assert.equal((await launch()).newestProgress(first.SAVE_KEY), raw);
const key = first.cloudKey(first.SAVE_KEY);
const {bank} = JSON.parse(storage.get(key));
storage.delete(key + '-' + bank + '-0');
assert.equal((await launch()).newestProgress(first.SAVE_KEY), null);
storage.clear();
const second = await launch(2);
assert.equal(second.activeCharacter, 2);
second.backupCloudProgress(second.SAVE_KEY, raw);
await second.cloudJob;
const restored = await launch();
assert.equal(restored.activeCharacter, 2);
assert.equal(restored.newestProgress(second.SAVE_KEY), raw);
assert.equal(restored.cloudSlots[2].name, 'Кирилл');
assert.equal((await launch(1)).activeCharacter, 1);
console.log('VK cloud: Unicode, incomplete backup rejected, secondary slot restored without local storage');
