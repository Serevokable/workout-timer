/* Workout file parser and step builder. No DOM. Works in the browser (window.WT) and Node (module.exports). */
(function (root) {
  'use strict';

  var REP_SECONDS = 3;

  function ParseError(line, message) {
    this.line = line;
    this.message = message;
  }

  // "30s", "1m", "1m30s" -> seconds, or null
  function parseDuration(s) {
    var m = /^(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?$/i.exec(String(s).trim());
    if (!m || (m[1] === undefined && m[2] === undefined)) return null;
    var secs = (parseInt(m[1] || '0', 10) * 60) + parseInt(m[2] || '0', 10);
    return secs > 0 ? secs : null;
  }

  function formatDuration(secs) {
    secs = Math.round(secs);
    var m = Math.floor(secs / 60), s = secs % 60;
    if (m && s) return m + 'm' + s + 's';
    if (m) return m + 'm';
    return s + 's';
  }

  function formatClock(secs) {
    secs = Math.max(0, Math.floor(secs));
    var m = Math.floor(secs / 60), s = secs % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  // One comma-separated part of a do: line -> array of units {side, sets, kind:'hold'|'reps', value, weight}
  function parsePart(raw, lineNo) {
    var s = raw.trim().toLowerCase().replace(/\s+/g, ' ').replace(/×/g, 'x');
    if (!s) throw new ParseError(lineNo, 'There is an empty part in "do:". Check for a doubled comma.');
    var side = null, each = false, weight = null, m;

    if ((m = /^(left|right) (.+)$/.exec(s))) { side = m[1]; s = m[2]; }
    if ((m = /^(.+?) each (side|leg)$/.exec(s))) { each = true; s = m[1]; }
    if (side && each) throw new ParseError(lineNo, '"' + raw.trim() + '" says both a side and "each side". Use one.');
    if ((m = /^(.+?) ?@ ?(\d+(?:\.\d+)? ?(?:kg|lb|lbs)?)$/.exec(s))) { s = m[1]; weight = m[2].replace(/\s/g, ''); }

    var sets = 1, body = s, hasX = false;
    if ((m = /^(\d+) ?x ?(.+)$/.exec(s))) { sets = parseInt(m[1], 10); body = m[2]; hasX = true; }
    if (sets < 1) throw new ParseError(lineNo, 'Sets must be at least 1 in "' + raw.trim() + '".');

    var unit;
    var dur = parseDuration(body);
    if (dur !== null) {
      unit = { kind: 'hold', value: dur };
    } else if ((m = /^(\d+)( reps?)?$/.exec(body)) && (m[2] || hasX)) {
      var reps = parseInt(m[1], 10);
      if (reps < 1) throw new ParseError(lineNo, 'Reps must be at least 1 in "' + raw.trim() + '".');
      unit = { kind: 'reps', value: reps };
    } else {
      throw new ParseError(lineNo, 'I don\'t understand "' + raw.trim() + '". Try something like "8 reps", "2 x 10", "3 x 30s" or "30s each side".');
    }
    if (weight && unit.kind !== 'reps') throw new ParseError(lineNo, 'A weight (@) only goes with reps, not a timed hold.');
    unit.sets = sets;
    unit.weight = weight;

    if (each) {
      return [
        Object.assign({}, unit, { side: 'left' }),
        Object.assign({}, unit, { side: 'right' })
      ];
    }
    unit.side = side;
    return [unit];
  }

  var HEADER_KEYS = ['type', 'version', 'rest', 'switch', 'ready'];

  function parseWorkout(text) {
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    var w = { name: null, type: null, version: null, rest: 10, switch: 5, ready: 5, exercises: [] };
    var cur = null, seen = {};

    function durationOrThrow(val, lineNo, key) {
      var d = parseDuration(val);
      if (d === null) throw new ParseError(lineNo, '"' + key + ': ' + val + '" is not a time. Write it like 10s or 1m30s.');
      return d;
    }

    for (var i = 0; i < lines.length; i++) {
      var lineNo = i + 1;
      var line = lines[i].trim();
      if (!line) continue;
      var m;

      if ((m = /^##\s*(.*)$/.exec(line))) {
        if (!w.name) throw new ParseError(lineNo, 'The file must start with "# Workout name" before any exercise.');
        if (!m[1].trim()) throw new ParseError(lineNo, 'This exercise has no name after "##".');
        if (cur && !cur.parts) throw new ParseError(cur.line, '"' + cur.name + '" has no "do:" line.');
        cur = { name: m[1].trim(), line: lineNo, parts: null, units: null, cues: [], rest: null };
        w.exercises.push(cur);
        continue;
      }
      if ((m = /^#\s*(.*)$/.exec(line))) {
        if (w.name) throw new ParseError(lineNo, 'There can only be one "# Workout name" line. Exercises start with "##".');
        if (!m[1].trim()) throw new ParseError(lineNo, 'The workout has no name after "#".');
        w.name = m[1].trim();
        continue;
      }
      if (!(m = /^([a-z]+)\s*:\s*(.*)$/i.exec(line))) {
        throw new ParseError(lineNo, 'I don\'t understand this line: "' + line + '". Lines should look like "do: ..." or "cue: ...".');
      }
      var key = m[1].toLowerCase(), val = m[2].trim();
      if (!w.name) throw new ParseError(lineNo, 'The file must start with "# Workout name".');

      if (!cur) {
        if (HEADER_KEYS.indexOf(key) < 0) throw new ParseError(lineNo, '"' + key + ':" doesn\'t belong in the header. Allowed: ' + HEADER_KEYS.join(', ') + '.');
        if (seen[key]) throw new ParseError(lineNo, '"' + key + ':" appears twice.');
        seen[key] = true;
        if (key === 'type') {
          if (val !== 'mobility' && val !== 'strength') throw new ParseError(lineNo, 'type must be "mobility" or "strength".');
          w.type = val;
        } else if (key === 'version') {
          if (!val) throw new ParseError(lineNo, 'version needs a date, like 2026-11-27.');
          w.version = val;
        } else {
          w[key] = durationOrThrow(val, lineNo, key);
        }
        continue;
      }

      if (key === 'do') {
        if (cur.parts) throw new ParseError(lineNo, '"' + cur.name + '" has two "do:" lines. Put all parts on one, separated by commas.');
        if (!val) throw new ParseError(lineNo, '"do:" is empty.');
        cur.doText = val;
        cur.parts = val.split(',');
        cur.units = [];
        for (var p = 0; p < cur.parts.length; p++) cur.units = cur.units.concat(parsePart(cur.parts[p], lineNo));
      } else if (key === 'cue') {
        if (val) cur.cues.push(val);
      } else if (key === 'rest') {
        cur.rest = durationOrThrow(val, lineNo, 'rest');
      } else {
        throw new ParseError(lineNo, '"' + key + ':" isn\'t allowed in an exercise. Use do, cue or rest.');
      }
    }

    if (!w.name) throw new ParseError(1, 'The file must start with "# Workout name".');
    if (!w.type) throw new ParseError(1, 'The header is missing "type:" (mobility or strength).');
    if (!w.version) throw new ParseError(1, 'The header is missing "version:" (a date like 2026-11-27).');
    if (!w.exercises.length) throw new ParseError(lines.length, 'There are no exercises. Each one starts with "## Name".');
    if (cur && !cur.parts) throw new ParseError(cur.line, '"' + cur.name + '" has no "do:" line.');

    w.exercises.forEach(function (ex) { delete ex.parts; });
    return w;
  }

  // Wraps parseWorkout so callers get {ok, workout} or {ok:false, line, message}
  function tryParse(text) {
    try {
      return { ok: true, workout: parseWorkout(text) };
    } catch (e) {
      if (e instanceof ParseError) return { ok: false, line: e.line, message: e.message };
      throw e;
    }
  }

  function sideLabel(side) { return side === 'left' ? 'Left' : side === 'right' ? 'Right' : ''; }

  /*
   * Turn a workout into a flat list of steps.
   * A timed set is: wait (shows what's next, waits for Start) -> ready (countdown) -> hold.
   * A rep set is: wait -> reps. There's no timer to get into position for, so no countdown.
   * No rests and no auto-start between sets, sides or exercises. The header's rest: and switch:
   * lines are still accepted so older files import, but the player doesn't use them.
   * opts.extraHold: optional seconds added to every timed hold. Default 0.
   * Step kinds: wait, ready, hold, reps. Timed steps have `duration` (seconds).
   */
  var WAIT_ESTIMATE = 5; // seconds counted per Start tap in the time estimate

  function buildSteps(w, opts) {
    var extra = (opts && typeof opts.extraHold === 'number') ? opts.extraHold : 0;
    var steps = [];
    var prevSide = null;
    w.exercises.forEach(function (ex, exIndex) {
      var base = { exercise: ex.name, exIndex: exIndex, cues: ex.cues };
      ex.units.forEach(function (u, ui) {
        // Sets are counted per side so "left 2 x 40s" reads "Set 1 of 2" on the left.
        var sideSets = ex.units.filter(function (x) { return x.side === u.side; }).reduce(function (n, x) { return n + x.sets; }, 0);
        var sideDone = ex.units.slice(0, ui).filter(function (x) { return x.side === u.side; }).reduce(function (n, x) { return n + x.sets; }, 0);
        for (var s = 0; s < u.sets; s++) {
          var info = Object.assign({}, base, { side: u.side, set: sideDone + s + 1, sets: sideSets });
          var work = u.kind === 'hold'
            ? Object.assign({}, info, { kind: 'hold', duration: u.value + extra, written: u.value, extra: extra, label: 'Hold' })
            : Object.assign({}, info, { kind: 'reps', reps: u.value, weight: u.weight, estimate: u.value * REP_SECONDS, label: u.value + ' reps' });
          var switching = s === 0 && ui > 0 && u.side && prevSide && u.side !== prevSide;
          steps.push(Object.assign({}, info, {
            kind: 'wait', estimate: WAIT_ESTIMATE, switching: !!switching, work: work,
            label: switching ? 'Switch to ' + u.side : (ui === 0 && s === 0 ? 'Next exercise' : 'Next set')
          }));
          if (u.kind === 'hold') steps.push(Object.assign({}, info, { kind: 'ready', duration: w.ready, work: work, label: 'Get ready' }));
          steps.push(work);
          prevSide = u.side;
        }
      });
      prevSide = null;
    });
    return steps;
  }

  function estimateSeconds(w, opts) {
    return buildSteps(w, opts).reduce(function (t, st) { return t + (st.duration || st.estimate || 0); }, 0);
  }

  var api = {
    parseWorkout: parseWorkout,
    tryParse: tryParse,
    buildSteps: buildSteps,
    estimateSeconds: estimateSeconds,
    parseDuration: parseDuration,
    formatDuration: formatDuration,
    formatClock: formatClock,
    sideLabel: sideLabel,
    ParseError: ParseError
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WT = api;
})(this);
