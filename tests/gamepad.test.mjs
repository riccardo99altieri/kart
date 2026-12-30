import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDLE, readPad } from '../src/ui/gamepad.js';

/** Controller finto: `on` = { indice pulsante: valore }. */
const pad = (axes = [], on = {}, mapping = 'standard') => ({
  mapping,
  axes: [0, 1, 2, 3].map((i) => axes[i] ?? 0),
  buttons: Array.from({ length: 17 }, (_, i) => ({ value: on[i] ?? 0, pressed: (on[i] ?? 0) > 0.1 })),
});

test('controller: la levetta sterza tutto o niente, come le frecce', () => {
  assert.equal(readPad(pad()).dir, 0);
  assert.equal(readPad(pad([0.2])).dir, 0, 'gioco della levetta a riposo');
  for (const x of [0.4, 0.7, 1]) {
    assert.equal(readPad(pad([x])).dir, 1);
    assert.equal(readPad(pad([-x])).dir, -1);
  }
  assert.equal(readPad(pad([], { 14: 1 })).dir, -1);
  assert.equal(readPad(pad([], { 15: 1 })).dir, 1);
});

test('controller: vicino alla soglia i comandi non tremano', () => {
  const right = readPad(pad([0.4]));
  assert.equal(readPad(pad([0.3]), right).dir, 1);
  assert.equal(readPad(pad([0.3]), IDLE).dir, 0);
  assert.equal(readPad(pad([-0.3]), right).dir, 0);
  const lt = readPad(pad([], { 6: 0.4 }));
  assert.ok(lt.item && readPad(pad([], { 6: 0.3 }), lt).item);
  assert.ok(!readPad(pad([], { 6: 0.1 }), lt).item);
});

test('controller: grilletto destro derapa, sinistro usa lo strumento, A B X Y fanno le acrobazie', () => {
  const drift = readPad(pad([-1], { 7: 1 }));
  assert.deepEqual([drift.dir, drift.drift, drift.item, drift.trick], [-1, true, false, false]);
  const item = readPad(pad([1], { 6: 1 }));
  assert.deepEqual([item.dir, item.drift, item.item, item.back], [1, false, true, false]);
  for (const b of [0, 1, 2, 3]) assert.ok(readPad(pad([], { [b]: 1 })).trick);
  for (const b of [4, 5, 8, 9]) assert.ok(!readPad(pad([], { [b]: 1 })).trick);
});

test("controller: all'indietro solo con la levetta più in giù che di lato", () => {
  assert.ok(readPad(pad([0, 1], { 6: 1 })).back);
  assert.ok(readPad(pad([1, 0, 0, 1], { 6: 1 })).back, 'levetta destra, sterzando con la sinistra');
  assert.ok(!readPad(pad([0.85, 0.55], { 6: 1 })).back);
  assert.ok(!readPad(pad([0, -1], { 6: 1 })).back);
});

test('controller: in avanti solo con la levetta più in su che di lato', () => {
  assert.ok(readPad(pad([0, -1], { 6: 1 })).ahead);
  assert.ok(readPad(pad([1, 0, 0, -1], { 6: 1 })).ahead, 'levetta destra, sterzando con la sinistra');
  assert.ok(!readPad(pad([0.85, -0.55], { 6: 1 })).ahead);
  assert.ok(!readPad(pad([0, 1], { 6: 1 })).ahead);
});

test('controller sconosciuto al browser: valgono anche i dorsali e gli assi storti non fanno danni', () => {
  const s = readPad(pad([0, 0, -1, 1], { 5: 1 }, ''));
  assert.ok(s.drift && !s.back && !s.item);
  assert.ok(readPad(pad([], { 4: 1 }, '')).item);
});
