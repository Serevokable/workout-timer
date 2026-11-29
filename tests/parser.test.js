// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const WT = require('../parser.js');

const mobility = fs.readFileSync(path.join(__dirname, 'mobility.txt'), 'utf8');
const header = '# T\ntype: mobility\nversion: 2026-11-27\n';
const one = (doLine) => WT.parseWorkout(header + '## Ex\ndo: ' + doLine).exercises[0].units;

test('appendix file parses', () => {
  const w = WT.parseWorkout(mobility);
  assert.equal(w.name, 'Mobility Routine — Hips, Glutes and Back');
  assert.equal(w.type, 'mobility');
  assert.equal(w.version, '2026-11-27');
  assert.equal(w.exercises.length, 7);
  assert.equal(w.exercises[1].cues.length, 3);
});

test('appendix estimate is 9 to 12 min (with and without the +5s)', () => {
  const w = WT.parseWorkout(mobility);
  for (const extraHold of [0, 5]) {
    const secs = WT.estimateSeconds(w, { extraHold });
    assert.ok(secs >= 540 && secs <= 720, `estimate ${secs}s with +${extraHold}`);
  }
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

test('+5s goes on every hold and nowhere else', () => {
  const w = WT.parseWorkout(header + 'rest: 10s\nswitch: 5s\nready: 5s\n## A\ndo: left 2 x 40s, right 1 x 30s');
  const steps = WT.buildSteps(w, { extraHold: 5 });
  assert.deepEqual(steps.map((s) => s.kind + ':' + (s.duration || '') + ':' + (s.side || '')), [
    'ready:5:left', 'hold:45:left', 'rest:10:left', 'ready:5:left', 'hold:45:left',
    'switch:5:right', 'ready:5:right', 'hold:35:right'
  ]);
  assert.equal(steps[4].set, 2);
  assert.equal(steps[4].sets, 2);
  assert.equal(steps[7].set, 1);
  assert.equal(steps[7].sets, 1);
  assert.equal(WT.buildSteps(w, { extraHold: 0 })[1].duration, 40);
});

test('rep sets and exercise rest override', () => {
  const w = WT.parseWorkout(header + '## A\ndo: 2 x 10\nrest: 20s');
  assert.deepEqual(WT.buildSteps(w).map((s) => s.kind + ':' + (s.duration || s.reps)), ['reps:10', 'rest:20', 'reps:10']);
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
