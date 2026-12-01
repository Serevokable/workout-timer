// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const WT = require('../parser.js');

const mobility = fs.readFileSync(path.join(__dirname, 'mobility.txt'), 'utf8');
const header = '# T\ntype: mobility\nversion: 2026-11-27\n';
const one = (doLine) => WT.parseWorkout(header + '## Ex\ndo: ' + doLine).exercises[0].units;

test('built-in routine parses', () => {
  const w = WT.parseWorkout(mobility);
  assert.equal(w.name, 'Mobility Routine — Hips, Glutes and Back');
  assert.equal(w.type, 'mobility');
  assert.equal(w.exercises.length, 8);
  assert.equal(w.exercises[1].name, 'Adductor rock-back (groin)');
});

test('built-in estimate is 9 to 13 min', () => {
  const secs = WT.estimateSeconds(WT.parseWorkout(mobility));
  assert.ok(secs >= 540 && secs <= 780, `estimate ${secs}s`);
});

test('do: table rows', () => {
  assert.deepEqual(one('8 reps'), [{ kind: 'reps', value: 8, sets: 1, weight: null, side: null }]);
  assert.deepEqual(one('2 x 10'), [{ kind: 'reps', value: 10, sets: 2, weight: null, side: null }]);
  assert.deepEqual(one('3 x 30s'), [{ kind: 'hold', value: 30, sets: 3, weight: null, side: null }]);
  const es = one('30s each side');
  assert.deepEqual(es.map((u) => [u.side, u.kind, u.value]), [['left', 'hold', 30], ['right', 'hold', 30]]);
  const el = one('12 reps each leg');
  assert.deepEqual(el.map((u) => [u.side, u.kind, u.value]), [['left', 'reps', 12], ['right', 'reps', 12]]);
  const lr = one('left 2 x 40s, right 1 x 30s');
  assert.deepEqual(lr.map((u) => [u.side, u.sets, u.value]), [['left', 2, 40], ['right', 1, 30]]);
  assert.equal(one('1m30s')[0].value, 90);
  assert.equal(one('3 x 8 @ 20kg')[0].weight, '20kg');
});

test('every set waits for Start, then counts down; no rests or auto-start', () => {
  const w = WT.parseWorkout(header + 'rest: 10s\nswitch: 5s\nready: 5s\n## A\ndo: left 2 x 40s, right 1 x 30s\n## B\ndo: 2 x 10');
  const steps = WT.buildSteps(w);
  assert.deepEqual(steps.map((s) => s.kind + ':' + (s.duration || s.reps || '') + ':' + (s.side || '')), [
    'wait::left', 'ready:5:left', 'hold:40:left',
    'wait::left', 'ready:5:left', 'hold:40:left',
    'wait::right', 'ready:5:right', 'hold:30:right',
    'wait::', 'ready:5:', 'reps:10:',
    'wait::', 'ready:5:', 'reps:10:'
  ]);
  assert.equal(steps[6].label, 'Switch to right');
  assert.equal(steps[3].label, 'Next set');
  assert.equal(steps[9].label, 'Next exercise');
  assert.equal(steps[5].set, 2);
  assert.equal(steps[8].sets, 1);
  assert.equal(WT.buildSteps(w, { extraHold: 5 })[2].duration, 45);
});

test('bad input gives the line number', () => {
  const cases = [
    ['type: mobility', 1],
    [header + '## A\ndo: 8 burpees', 5],
    [header + '## A\ncue: no do line', 4],
    [header + 'colour: red\n## A\ndo: 8 reps', 4],
    [header + '## A\ndo: left 30s each side', 5],
    [header + '## A\ndo: 8 reps\n\nfoo bar', 7],
    ['# T\ntype: cardio\nversion: x\n## A\ndo: 8 reps', 2],
    [header + 'rest: soon\n## A\ndo: 8 reps', 4],
    [header + '## A\ndo: 8', 5],
    ['# T\ntype: mobility\n## A\ndo: 8 reps', 1],
  ];
  for (const [text, line] of cases) {
    const r = WT.tryParse(text);
    assert.equal(r.ok, false, text);
    assert.equal(r.line, line, text + ' -> ' + r.message);
    assert.ok(r.message.length > 10);
  }
});
