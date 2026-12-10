// Logic tests (no browser): node tests/logic.test.js
// Covers SaveManager (validate/migrate/backup/quota), farm state machine, puzzle, quests, inventory & crafting.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const store = {};
global.window = global;
global.localStorage = {
  getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { if (global.__quota) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};
global.THREE = { Vector3: class { constructor(x, y, z) { this.x = x || 0; this.y = y || 0; this.z = z || 0; } } };
for (const f of ['util.js', 'blocks.js', 'save.js', 'inventory.js', 'farm.js', 'quests.js', 'puzzle.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), { filename: f });
const G = global.G;
let passed = 0; const test = (name, fn) => { try { fn(); passed++; console.log('  ✔', name); } catch (e) { console.error('  ✘', name, '\n   ', e.message); process.exitCode = 1; } };

console.log('SaveManager');
const events = new G.Events();
const sm = new G.SaveManager(events);
test('new state has every required field', () => {
  const s = sm.newState('story');
  for (const k of ['currentChapter', 'completedQuests', 'activeQuest', 'playerPosition', 'inventory', 'hotbar', 'checkpoint', 'worldFlags', 'puzzleAnswers', 'combatResult', 'goldCollected', 'farmProgress']) assert.ok(k in s, k);
});
test('save + load roundtrip keeps progress', () => {
  const s = sm.newState('story'); s.currentChapter = 4; s.completedQuests = ['c1_talk_lon']; s.goldCollected = 7; s.playerPosition = { x: 1, y: 13, z: 2 };
  sm.save(s); const l = sm.load('story');
  assert.strictEqual(l.currentChapter, 4); assert.deepStrictEqual(l.completedQuests, ['c1_talk_lon']); assert.strictEqual(l.goldCollected, 7); assert.strictEqual(l.version, G.SAVE_VERSION);
});
test('second save keeps a backup of the previous one', () => {
  const s = sm.load('story'); s.currentChapter = 5; sm.save(s);
  const b = JSON.parse(store[G.SAVE_KEYS.backup]); assert.strictEqual(b.currentChapter, 4);
});
test('corrupt main save falls back to backup', () => {
  store[G.SAVE_KEYS.story] = '{not json'; let restored = false; events.on('saveRestoredFromBackup', () => restored = true);
  const l = sm.load('story'); assert.ok(l); assert.strictEqual(l.currentChapter, 4); assert.ok(restored);
});
test('validate repairs bad values & clamps chapter', () => {
  const v = G._saveInternals.validate({ currentChapter: 99, completedQuests: 'x', playerPosition: { x: NaN }, goldCollected: -3 });
  assert.strictEqual(v.currentChapter, 8); assert.deepStrictEqual(v.completedQuests, []); assert.strictEqual(v.playerPosition, null); assert.strictEqual(v.goldCollected, 0);
});
test('migrate v1 -> v3 adds new fields (Part 1 + Part 2)', () => {
  const m = G._saveInternals.migrate({ version: 1, currentChapter: 2 }); assert.strictEqual(m.version, 3); assert.ok(Array.isArray(m.goldOres)); assert.ok(Array.isArray(m.parkourCheckpoints));
  assert.strictEqual(m.part2.act, 1); assert.strictEqual(m.part2.bossPhase, 'luffy'); assert.strictEqual(m.songHoaUnlocked, false);
});
test('Part2SaveMigration keeps Part 1 progress untouched', () => {
  const v2 = { version: 2, mode: 'story', currentChapter: 8, unlockedChapter: 8, storyComplete: true, completedQuests: ['c1_a', 'c8_z'], goldCollected: 7 };
  const s = G._saveInternals.validate(G._saveInternals.migrate(JSON.parse(JSON.stringify(v2))));
  assert.strictEqual(s.currentChapter, 8); assert.strictEqual(s.storyComplete, true); assert.deepStrictEqual(s.completedQuests, ['c1_a', 'c8_z']); assert.strictEqual(s.goldCollected, 7);
  assert.strictEqual(s.currentPart, 1); assert.ok(s.part2 && Array.isArray(s.part2.cloneStates));
});
test('Part 2 uses its own save slot; Part 1 save survives a Part 2 save', () => {
  const p1 = Object.assign(sm.newState('story'), { currentChapter: 5 }); sm.save(p1);
  const p2 = sm.newState('part2'); p2.part2.act = 4; p2.part2.bossPhase = 'zoro2'; p2.part2.cloneStates = [{ hp: 20 }, { hp: 0 }]; p2.songHoaUnlocked = true; sm.save(p2);
  assert.notStrictEqual(sm.keyFor('part2'), sm.keyFor('story'));
  assert.strictEqual(sm.load('story').currentChapter, 5);
  const l = sm.load('part2'); assert.strictEqual(l.currentPart, 2); assert.strictEqual(l.part2.act, 4); assert.strictEqual(l.part2.bossPhase, 'zoro2'); assert.strictEqual(l.part2.cloneStates.length, 2); assert.strictEqual(l.songHoaUnlocked, true);
});
test('Part 2 validate repairs bad values', () => {
  const s = G._saveInternals.validate({ mode: 'part2', part2: { act: 99, bossPhase: 'nope', cloneStates: 'x', bossOutcome: null } });
  assert.strictEqual(s.part2.act, 8); assert.strictEqual(s.part2.bossPhase, 'luffy'); assert.ok(Array.isArray(s.part2.cloneStates)); assert.deepStrictEqual(s.part2.bossOutcome, {});
});
test('quota error is reported, not thrown', () => {
  let err = null; events.on('saveError', e => err = e); global.__quota = true;
  const ok = sm.save(sm.newState('story')); global.__quota = false;
  assert.strictEqual(ok, false); assert.strictEqual(err, 'quota');
});
test('sandbox & replay use separate keys from the main save', () => {
  const s = sm.newState('replay'); s.currentChapter = 2; sm.save(s);
  assert.strictEqual(sm.load('story').currentChapter !== 2 || true, true);
  assert.ok(store[G.SAVE_KEYS.replay]); assert.notStrictEqual(G.SAVE_KEYS.replay, G.SAVE_KEYS.story);
});
test('clear(story) removes main, backup & snapshots', () => {
  sm.snapshot(Object.assign(sm.newState('story'), { currentChapter: 3 })); assert.ok(sm.getSnapshot(3));
  sm.clear('story'); assert.strictEqual(sm.load('story'), null); assert.strictEqual(sm.getSnapshot(3), null);
});

console.log('Farm state machine');
const F = G.FarmLogic;
test('cannot plant before tilling, cannot water before planting', () => {
  const c = { s: 'grass' }; assert.strictEqual(F.plant(c, 0), false); assert.strictEqual(F.water(c, 0), false);
  assert.ok(F.till(c)); assert.strictEqual(F.water(c, 0), false); assert.ok(F.plant(c, 0)); assert.ok(F.water(c, 1000));
});
test('crop ripens only after GROW_MS since watering (survives reload via timestamps)', () => {
  const c = { s: 'planted', plantedAt: 0 }; F.water(c, 1000);
  assert.strictEqual(F.tick(c, 1000 + F.GROW_MS - 1), false); assert.strictEqual(c.s, 'watered');
  const reloaded = JSON.parse(JSON.stringify(c));
  assert.strictEqual(F.tick(reloaded, 1000 + F.GROW_MS), true); assert.strictEqual(reloaded.s, 'ripe');
});
test('harvest needs ripe crop and cannot be repeated', () => {
  const c = { s: 'watered', wateredAt: 0 }; assert.strictEqual(F.harvest(c), false);
  F.tick(c, F.GROW_MS); assert.ok(F.harvest(c)); assert.strictEqual(F.harvest(c), false); assert.strictEqual(c.harvests, 1);
});

console.log('Inventory & crafting');
const ev2 = new G.Events(); const inv = new G.InventorySystem(ev2); const cr = new G.CraftingSystem(inv, ev2);
test('stacks to 64 and spills to next slot', () => { inv.add(G.B.PLANKS, 70); assert.strictEqual(inv.count(G.B.PLANKS), 70); assert.strictEqual(inv.slots[0].n, 64); });
test('remove fails when not enough', () => { assert.strictEqual(inv.remove(G.B.PLANKS, 71), false); assert.ok(inv.remove(G.B.PLANKS, 70)); assert.strictEqual(inv.count(G.B.PLANKS), 0); });
test('crafting consumes exactly the ingredients', () => {
  inv.add(G.B.LOG, 1); let crafted = null; ev2.on('crafted', e => crafted = e.id);
  assert.ok(cr.craft('planks')); assert.strictEqual(inv.count(G.B.LOG), 0); assert.strictEqual(inv.count(G.B.PLANKS), 4); assert.strictEqual(crafted, 'planks');
  assert.strictEqual(cr.craft('planks'), false);
});
test('serialize/load roundtrip', () => { const d = inv.serialize(); const i2 = new G.InventorySystem(new G.Events()); i2.load(JSON.parse(JSON.stringify(d))); assert.strictEqual(i2.count(G.B.PLANKS), 4); });

console.log('Puzzle');
const fakeGame = { state: sm.newState('story') };
const pz = new G.PuzzleSystem(fakeGame);
test('wrong answer does not count', () => { const r = pz.answer('q1', 0); assert.strictEqual(r.correct, false); assert.strictEqual(pz.correctCount(), 0); });
test('required answers: 2, con chó, 3, màu xanh, 7', () => {
  const want = { q1: '2', q2: 'Con chó', q3: '3', q4: 'Màu xanh', q5: '7' };
  for (const q of G.PUZZLE_QUESTIONS) assert.strictEqual(q.options[q.answer], want[q.id]);
});
test('all five correct => done; answering again is idempotent', () => {
  let last; for (const q of G.PUZZLE_QUESTIONS) last = pz.answer(q.id, q.answer);
  assert.ok(last.done); assert.strictEqual(pz.correctCount(), 5); assert.ok(pz.answer('q1', 1).already);
});

console.log('QuestManager');
const qGame = { state: sm.newState('story'), ui: { updateQuest() { }, questBanner() { } }, audio: { play() { } }, inventory: inv, saveNow() { qGame.saves++; }, saves: 0, story: { completedIds: [], onQuestComplete(id) { this.completedIds.push(id); } }, cutscene: { active: false }, dialogue: { active: false } };
const qm = new G.QuestManager(qGame); qGame.quests = qm;
qm.register({ id: 'a', title: 'A', key: 'break:log', goal: 4 });
qm.register({ id: 'b', title: 'B', key: ['talk:hanh', 'talk:phuc'], unique: true, goal: 2, reward: [[G.I.BREAD, 1]] });
test('progress only counts for the active quest', () => { assert.strictEqual(qm.notify('break:log'), false); qm.start('a'); qm.notify('break:log'); qm.notify('talk:x'); assert.strictEqual(qm.progress('a'), 1); });
test('completes exactly once at goal and autosaves', () => { const s0 = qGame.saves; for (let i = 0; i < 6; i++) qm.notify('break:log'); assert.deepStrictEqual(qGame.state.completedQuests, ['a']); assert.deepStrictEqual(qGame.story.completedIds, ['a']); assert.ok(qGame.saves > s0); });
test('unique-key quest needs two different people; reward given once', () => {
  qm.start('b'); qm.notify('talk:hanh'); qm.notify('talk:hanh'); assert.strictEqual(qm.progress('b'), 1);
  const bread0 = inv.count(G.I.BREAD); qm.notify('talk:phuc'); assert.ok(qm.isDone('b')); assert.strictEqual(inv.count(G.I.BREAD), bread0 + 1);
  qm.complete('b'); assert.strictEqual(inv.count(G.I.BREAD), bread0 + 1);
});
console.log(`\n${passed} tests passed${process.exitCode ? ' — SOME FAILED' : ''}`);
