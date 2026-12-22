/* Workout Timer: screens, storage, player engine, beeps, vibration, wake lock. Needs parser.js (WT) and default-workout.js. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };

  /* ---------- storage ---------- */
  var KEY_W = 'wt.workouts.v1', KEY_S = 'wt.settings.v2';
  var memory = {};
  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
    catch (e) { return key in memory ? memory[key] : fallback; }
  }
  function save(key, val) {
    memory[key] = val;
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* storage blocked: keep in memory */ }
  }

  var settings = Object.assign({ sound: true, vibrate: true, extraHold: 0 }, load(KEY_S, {}));
  var workouts = load(KEY_W, null);
  if (!workouts) {
    var d = WT.parseWorkout(window.DEFAULT_WORKOUT);
    workouts = {};
    workouts[d.name] = { text: window.DEFAULT_WORKOUT };
    save(KEY_W, workouts);
  }
  // When the built-in routine is updated in the app, replace an older saved copy of it.
  (function upgradeBuiltIn() {
    try {
      var d = WT.parseWorkout(window.DEFAULT_WORKOUT), saved = workouts[d.name];
      if (!saved) return;
      var old = WT.parseWorkout(saved.text);
      if (String(old.version) < String(d.version)) { workouts[d.name] = { text: window.DEFAULT_WORKOUT }; save(KEY_W, workouts); }
    } catch (e) { /* leave saved workouts alone */ }
  })();
  function parsed(name) { return WT.parseWorkout(workouts[name].text); }
  function opts() { return { extraHold: settings.extraHold }; }
  function mins(secs) { return Math.round(secs / 60) + ' min'; }

  /* ---------- navigation ---------- */
  var screens = ['library', 'workout', 'player', 'finish', 'import', 'prefs'];
  var current = 'library';
  // The phone's Back button steps back through screens. Inside an embedded frame we skip browser history.
  var useHistory = window === window.top, pushed = 0;
  function show(name, push) {
    screens.forEach(function (s) { $('screen-' + s).hidden = s !== name; });
    current = name;
    window.scrollTo(0, 0);
    if (push && useHistory) { try { history.pushState({ s: name }, ''); pushed++; } catch (e) { /* ignore */ } }
  }
  function goHome() {
    if (pushed > 0) { history.back(); return; }
    renderLibrary(); show('library');
  }
  window.addEventListener('popstate', function () {
    pushed = Math.max(0, pushed - 1);
    if (current === 'player') { show('player', true); askEnd(); return; }
    renderLibrary(); show('library');
  });

  /* ---------- library ---------- */
  function renderLibrary() {
    var groups = { mobility: [], strength: [] };
    Object.keys(workouts).sort().forEach(function (name) {
      var w; try { w = parsed(name); } catch (e) { return; }
      groups[w.type].push(w);
    });
    ['mobility', 'strength'].forEach(function (type) {
      var el = $('group-' + type);
      if (!groups[type].length) { el.innerHTML = '<p class="empty">Nothing here yet</p>'; return; }
      el.innerHTML = groups[type].map(function (w) {
        return '<button class="card" data-name="' + esc(w.name) + '">' +
          '<span class="card-name">' + esc(w.name) + '</span>' +
          '<span class="card-meta"><b>' + mins(WT.estimateSeconds(w, opts())) + '</b><span>' + w.exercises.length + ' exercises</span><span>v ' + esc(w.version) + '</span></span>' +
          '</button>';
      }).join('');
    });
  }
  document.addEventListener('click', function (e) {
    var card = e.target.closest('.card[data-name]');
    if (card) openWorkout(card.getAttribute('data-name'));
  });

  /* ---------- workout ---------- */
  var openName = null;
  function openWorkout(name) {
    openName = name;
    var w = parsed(name);
    $('wk-name').textContent = w.name;
    $('wk-meta').textContent = 'About ' + mins(WT.estimateSeconds(w, opts())) + ' · ' + w.exercises.length + ' exercises · version ' + w.version +
      (settings.extraHold ? ' · holds include +' + settings.extraHold + 's' : '');
    $('wk-list').innerHTML = w.exercises.map(function (ex) {
      return '<li><span class="ex-name">' + esc(ex.name) + '</span><span class="ex-do">' + esc(ex.doText) + (ex.rest ? ' · rest ' + WT.formatDuration(ex.rest) : '') + '</span></li>';
    }).join('');
    $('wk-delete-confirm').hidden = true;
    $('wk-delete').hidden = false;
    show('workout', true);
  }
  $('wk-back').onclick = goHome;
  $('wk-delete').onclick = function () { $('wk-delete-confirm').hidden = false; $('wk-delete').hidden = true; };
  $('wk-delete-no').onclick = function () { $('wk-delete-confirm').hidden = true; $('wk-delete').hidden = false; };
  $('wk-delete-yes').onclick = function () {
    delete workouts[openName]; save(KEY_W, workouts);
    renderLibrary(); goHome();
  };
  $('wk-start').onclick = function () { startSession(openName); };

  /* ---------- sound and vibration ---------- */
  var audio = null;
  function unlockAudio() {
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
    } catch (e) { audio = null; }
  }
  function tone(freq, secs, vol) {
    if (!settings.sound || !audio) return;
    try {
      var t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
      o.type = 'square'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.35, t + 0.01);
      g.gain.setValueAtTime(vol || 0.35, t + secs - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
      o.connect(g); g.connect(audio.destination);
      o.start(t); o.stop(t + secs + 0.02);
    } catch (e) { /* ignore */ }
  }
  function buzz(pattern) { if (settings.vibrate && navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) { /* ignore */ } } }
  function shortCue() { tone(880, 0.12); buzz(80); }
  function longCue() { tone(1320, 0.6); buzz(400); }

  /* ---------- wake lock ---------- */
  var wakeLock = null;
  function lockScreen() {
    if (!('wakeLock' in navigator) || !session) return;
    navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }).catch(function () { /* refused: carry on */ });
  }
  function unlockScreen() { if (wakeLock) { try { wakeLock.release(); } catch (e) { /* ignore */ } wakeLock = null; } }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && session && !session.done) { lockScreen(); tick(); }
  });

  /* ---------- player engine ---------- */
  // All timing comes from timestamps, so pauses, throttling or a slow phone can't make it drift.
  var session = null, timer = null;
  var now = function () { return performance.now(); };

  function startSession(name) {
    unlockAudio();
    var w = parsed(name);
    var t = now();
    session = {
      w: w, steps: WT.buildSteps(w, opts()), i: 0,
      stepStart: t, stepAcc: 0,       // ms spent in this step before the latest resume
      sessStart: t, sessAcc: 0,       // ms of active session time before the latest resume
      paused: false, lastCue: null, tenShown: false, done: false
    };
    $('pl-cues').hidden = !!load('wt.cuesHidden', false);
    $('pl-cue-toggle').textContent = $('pl-cues').hidden ? 'Show cues' : 'Hide cues';
    $('pl-end-confirm').hidden = true;
    show('player', true);
    lockScreen();
    // He already tapped Start on the workout screen, so go straight into the first countdown or rep set.
    if (session.steps[0].kind === 'wait') goTo(1); else renderStep();
    clearInterval(timer);
    timer = setInterval(tick, 100);
  }
  function stepElapsed() { return session.stepAcc + (session.paused ? 0 : now() - session.stepStart); }
  function sessElapsed() { return session.sessAcc + (session.paused ? 0 : now() - session.sessStart); }

  function goTo(i, carryMs) {
    if (i < 0) i = 0;
    if (i >= session.steps.length) { finish(); return; }
    session.i = i;
    session.stepAcc = 0;
    session.stepStart = now() - (carryMs || 0);
    session.lastCue = null;
    renderStep();
  }

  function tick() {
    if (!session || session.done) return;
    var st = session.steps[session.i];
    if (st.duration) {
      var el = stepElapsed(), remain = st.duration * 1000 - el;
      if (remain <= 0) {
        // Only beep if we're close to the boundary (not after a long throttled gap).
        if (remain > -800) longCue();
        var next = session.steps[session.i + 1];
        goTo(session.i + 1, next && next.duration ? -remain : 0);
        return tick();
      }
      var secsLeft = Math.ceil(remain / 1000);
      if (secsLeft <= 3 && session.lastCue !== secsLeft) {
        session.lastCue = secsLeft;
        if ((secsLeft * 1000 - remain) < 600) shortCue();
      }
      $('pl-count').textContent = secsLeft;
      $('pl-bar').style.transform = 'scaleX(' + Math.min(1, el / (st.duration * 1000)).toFixed(4) + ')';
    }
    var total = sessElapsed() / 1000;
    $('pl-total').textContent = WT.formatClock(total);
    if (total >= 600 && !session.tenShown) {
      session.tenShown = true;
      $('pl-ten').hidden = false;
      $('pl-total-wrap').classList.add('ten');
      setTimeout(function () { $('pl-ten').hidden = true; }, 6000);
    }
  }

  function workText(w) { return w.kind === 'hold' ? 'Hold ' + WT.formatDuration(w.duration) : w.reps + ' reps' + (w.weight ? ' @ ' + w.weight : ''); }
  function describe(st) {
    if (!st) return 'Finish';
    var side = st.side ? ' · ' + WT.sideLabel(st.side) : '';
    if (st.kind === 'wait' || st.kind === 'ready') return st.exercise + side + ' · ' + workText(st.work);
    return st.exercise + side + ' · ' + workText(st);
  }
  // Index of the "wait" step that starts the set containing step i.
  function setStart(i) { while (i > 0 && session.steps[i].kind !== 'wait') i--; return i; }
  var setCount = function () { return session.steps.filter(function (x) { return x.kind === 'wait'; }).length; };

  function renderStep() {
    var st = session.steps[session.i];
    var p = $('screen-player');
    p.setAttribute('data-kind', st.kind);
    $('pl-ex').textContent = st.exercise;
    var bits = [];
    if (st.side) bits.push(WT.sideLabel(st.side));
    if (st.sets > 1) bits.push('Set ' + st.set + ' of ' + st.sets);
    $('pl-sub').textContent = bits.join(' · ');
    $('pl-phase').textContent = st.kind === 'reps' ? 'Reps' : st.label;
    $('pl-timed').hidden = !st.duration;
    $('pl-wait').hidden = st.kind !== 'wait';
    if (st.kind === 'wait') $('pl-wait-what').textContent = workText(st.work);
    $('pl-reps').hidden = st.kind !== 'reps';
    if (st.kind === 'reps') {
      $('pl-reps-n').textContent = st.reps;
      $('pl-weight').hidden = !st.weight;
      $('pl-weight').textContent = st.weight ? '@ ' + st.weight : '';
    } else {
      $('pl-count').textContent = st.duration;
      $('pl-bar').style.transform = 'scaleX(0)';
    }
    $('pl-extra').hidden = !(st.kind === 'hold' && st.extra);
    if (st.kind === 'hold' && st.extra) $('pl-extra').textContent = WT.formatDuration(st.written) + ' + ' + st.extra + 's to get set';
    if (st.kind === 'ready') {
      $('pl-extra').hidden = false;
      $('pl-extra').textContent = 'Then ' + workText(st.work).toLowerCase();
    }
    $('pl-cue-list').innerHTML = (st.cues || []).map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('');
    $('pl-cue-wrap').hidden = !(st.cues && st.cues.length);
    var nx = session.i + 1;
    while (nx < session.steps.length && session.steps[nx].kind !== 'wait') nx++;
    $('pl-next').textContent = describe(session.steps[nx]);
    $('pl-back').disabled = session.i === 0;
    var setNo = session.steps.slice(0, session.i + 1).filter(function (x) { return x.kind === 'wait'; }).length || 1;
    $('pl-step').textContent = 'Set ' + setNo + ' of ' + setCount();
    renderPause();
  }
  function renderPause() {
    $('pl-pause').textContent = session.paused ? 'Resume' : 'Pause';
    $('screen-player').classList.toggle('paused', session.paused);
  }
  function pause() {
    if (session.paused) return;
    var t = now();
    session.stepAcc += t - session.stepStart;
    session.sessAcc += t - session.sessStart;
    session.paused = true;
    renderPause();
  }
  function resume() {
    if (!session.paused) return;
    unlockAudio();
    var t = now();
    session.stepStart = t; session.sessStart = t;
    session.paused = false;
    renderPause();
  }
  function askEnd() { $('pl-end-confirm').hidden = false; }
  function stopSession() { clearInterval(timer); timer = null; if (session) session.done = true; unlockScreen(); }
  function finish() {
    var total = sessElapsed();
    stopSession();
    $('fin-name').textContent = session.w.name;
    $('fin-total').textContent = WT.formatClock(total / 1000);
    show('finish');
  }

  $('pl-pause').onclick = function () { session.paused ? resume() : pause(); };
  // Start and Done overlap on screen, so ignore the second tap of an accidental double-tap.
  function doubleTap() { return stepElapsed() < 500; }
  $('pl-done').onclick = function () { if (doubleTap()) return; unlockAudio(); tone(660, 0.08); goTo(session.i + 1); };
  $('pl-go').onclick = function () { if (doubleTap()) return; unlockAudio(); goTo(session.i + 1); };
  // Skip jumps to the next set's Start screen. Back goes to this set's Start screen, or the previous set's if already there.
  $('pl-skip').onclick = function () {
    var j = session.i + 1;
    while (j < session.steps.length && session.steps[j].kind !== 'wait') j++;
    goTo(j);
  };
  $('pl-back').onclick = function () {
    var j = setStart(session.i);
    if (j === session.i) j = setStart(Math.max(0, j - 1));
    goTo(j);
  };
  $('pl-end').onclick = askEnd;
  $('pl-end-no').onclick = function () { $('pl-end-confirm').hidden = true; };
  $('pl-end-yes').onclick = function () { $('pl-end-confirm').hidden = true; finish(); };
  $('pl-cue-toggle').onclick = function () {
    var hidden = !$('pl-cues').hidden;
    $('pl-cues').hidden = hidden;
    $('pl-cue-toggle').textContent = hidden ? 'Show cues' : 'Hide cues';
    save('wt.cuesHidden', hidden);
  };
  $('fin-done').onclick = function () { session = null; renderLibrary(); goHome(); };

  /* ---------- import ---------- */
  var importResult = null;
  function renderImportPreview() {
    var text = $('im-text').value;
    $('im-replace').hidden = true;
    if (!text.trim()) { importResult = null; $('im-preview').innerHTML = '<p class="muted">Paste a workout above to see a preview.</p>'; $('im-save').disabled = true; return; }
    var r = WT.tryParse(text);
    importResult = r;
    if (!r.ok) {
      $('im-preview').innerHTML = '<div class="error" role="alert"><b>Line ' + r.line + '</b> ' + esc(r.message) + '</div>';
      $('im-save').disabled = true;
      return;
    }
    var w = r.workout;
    $('im-preview').innerHTML =
      '<p class="pv-head"><b>' + esc(w.name) + '</b><br><span class="muted">' + esc(w.type) + ' · version ' + esc(w.version) + ' · about ' + mins(WT.estimateSeconds(w, opts())) +
      ' · rest ' + WT.formatDuration(w.rest) + ', switch ' + WT.formatDuration(w['switch']) + ', ready ' + WT.formatDuration(w.ready) + '</span></p>' +
      '<ol class="ex-list">' + w.exercises.map(function (ex) {
        return '<li><span class="ex-name">' + esc(ex.name) + '</span><span class="ex-do">' + esc(ex.doText) + ' · ' + ex.cues.length + ' cue' + (ex.cues.length === 1 ? '' : 's') + '</span></li>';
      }).join('') + '</ol>';
    $('im-save').disabled = false;
  }
  var debounce = null;
  $('im-text').addEventListener('input', function () { clearTimeout(debounce); debounce = setTimeout(renderImportPreview, 150); });
  $('im-file').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () { $('im-text').value = rd.result; renderImportPreview(); };
    rd.readAsText(f);
  });
  function doSave() {
    var w = importResult.workout;
    workouts[w.name] = { text: $('im-text').value };
    save(KEY_W, workouts);
    $('im-text').value = ''; renderImportPreview();
    renderLibrary();
    goHome();
  }
  $('im-save').onclick = function () {
    if (!importResult || !importResult.ok) return;
    if (workouts[importResult.workout.name]) { $('im-replace').hidden = false; $('im-replace-name').textContent = importResult.workout.name; return; }
    doSave();
  };
  $('im-replace-yes').onclick = doSave;
  $('im-replace-no').onclick = function () { $('im-replace').hidden = true; };
  $('im-back').onclick = function () { goHome(); };
  $('go-import').onclick = function () { renderImportPreview(); show('import', true); };

  /* ---------- settings ---------- */
  function renderPrefs() {
    $('pf-sound').checked = settings.sound;
    $('pf-vibrate').checked = settings.vibrate;
    $('pf-extra-val').textContent = settings.extraHold + 's';
  }
  function setPref(k, v) { settings[k] = v; save(KEY_S, settings); renderPrefs(); }
  $('pf-sound').onchange = function () { setPref('sound', this.checked); };
  $('pf-vibrate').onchange = function () { setPref('vibrate', this.checked); };
  $('pf-extra-minus').onclick = function () { setPref('extraHold', Math.max(0, settings.extraHold - 1)); };
  $('pf-extra-plus').onclick = function () { setPref('extraHold', Math.min(30, settings.extraHold + 1)); };
  $('pf-test').onclick = function () {
    unlockAudio();
    var was = settings.sound; settings.sound = true;
    shortCue(); setTimeout(shortCue, 1000); setTimeout(shortCue, 2000); setTimeout(longCue, 3000);
    setTimeout(function () { settings.sound = was; }, 3700);
  };
  $('go-prefs').onclick = function () { renderPrefs(); show('prefs', true); };
  $('pf-back').onclick = function () { renderLibrary(); goHome(); };

  /* ---------- boot ---------- */
  renderLibrary();
  show('library');
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    try { navigator.serviceWorker.register('sw.js').catch(function () { /* not available here */ }); } catch (e) { /* ignore */ }
  }
})();
