# Workout Timer App — Spec

Nov 30, 2026 · @Brad

## Overview

The app is a workout player for Brad's Android phone. It loads a workout, walks through it one exercise at a time, and times every hold, rest and side switch so he never has to count. Version 1 does mobility. Strength comes later, using the same file format.

**Decisions made (30 Nov 2026)**

| Question | Decision |
| --- | --- |
| Platform | Web app installed to the home screen (PWA). No Play Store. |
| Who writes the workouts | Claude writes them in the Health project. The current mobility routine goes in as the first one. |
| Updating workouts | When the plan changes, Claude gives Brad the new workout text and he pastes it into the app. |
| Logging | None. The app isn't linked to the Health Log sheet and doesn't keep a history. It's just for doing the session. |
| Users | Brad only. No accounts, no sign-in, no server. |

**Out of scope for version 1:** strength mode, session history, editing workouts in the app, syncing between devices.

## Tech approach

It's a plain HTML, CSS and JavaScript web app with no framework and no build step, hosted free on GitHub Pages. That keeps it small enough for Claude Code to change quickly and for nothing to break when libraries update.

- **Install:** open the site in Chrome on the phone, then use the menu's Install app or Add to home screen option. It opens full screen like a normal app.
- **Offline:** a service worker caches the whole app, so it works at the gym with no signal. Workouts are saved on the phone in the browser's storage.
- **Hosting:** GitHub Pages provides the HTTPS that installing and offline mode need. Brad will need a free GitHub account.
- **Screen stays on:** during a session the app holds a screen wake lock, so the timer stays visible and the beeps play. Chrome on Android has supported this since version 84 ([web-features explorer](https://web-platform-dx.github.io/web-features-explorer/features/screen-wake-lock)). The lock drops if he switches apps, so the app requests it again when he comes back.
- **Known limit:** with the screen locked or another app open, Android throttles web pages, so timers and beeps can't be trusted. This is from my own knowledge rather than a source I checked. If screen-off timing is ever needed, Claude Code can wrap the same app as a native Android app with Capacitor.
- **Sound:** beeps are generated with the Web Audio API, so there are no sound files. Browsers only allow sound after a tap, and the Start button counts as that tap. Vibration uses the Vibration API. Both of these are from my own knowledge too.

## Workout file format

Each workout is a plain-text file that a person can read and the app can parse. Claude writes it and Brad pastes it in. The full current mobility file is in the appendix.

```
# Mobility Routine — Hips, Glutes and Back
type: mobility
version: 2026-11-27
rest: 10s
switch: 5s
ready: 5s

## Half-kneeling hip flexor stretch
do: left 2 x 40s, right 1 x 30s
cue: Kneel on the left knee, tuck your tailbone, squeeze the glute.
```

**Header lines**

| Line | Meaning | Required |
| --- | --- | --- |
| `# Name` | Workout name. It's also the workout's identity: importing the same name replaces it. | Yes |
| `type:` | `mobility` or `strength`. Sets the group on the home screen. | Yes |
| `version:` | Date the workout was last changed, shown in the app. | Yes |
| `rest:` | Default rest between sets. | No, defaults to 10s |
| `switch:` | Gap to change sides. | No, defaults to 5s |
| `ready:` | Get-into-position countdown before each timed hold. | No, defaults to 5s |

**Exercise blocks** start with `## Exercise name` and take these lines:

- `do:` (required) says what to do. Any number of parts, separated by commas, run in the order written.
- `cue:` (optional) is the how-to text shown during the exercise. It can be repeated for several lines.
- `rest:` (optional) overrides the default rest for this exercise.

**What `do:` accepts**

| Written | Means | In the player |
| --- | --- | --- |
| `8 reps` | One set of 8 | Tap Done |
| `2 x 10` | 2 sets of 10 | Tap Done each set, rest between |
| `3 x 30s` | 3 holds of 30 sec | Timer each hold, rest between |
| `30s each side` | One 30 sec hold, left then right | Timer, switch gap, timer |
| `12 reps each leg` | One set per side, left then right | Tap Done, switch gap, tap Done |
| `left 2 x 40s, right 1 x 30s` | Different work per side | Runs the parts in order, with a switch gap between |

For the time estimate, each rep counts as 3 sec. Times are written as `30s` or `1m30s`. `each side` and `each leg` mean the same thing, and both start on the left. Anything the parser doesn't understand is rejected with the line number and a plain message, and nothing is saved.

**How updates work:** Claude changes the workout in the Health project and gives Brad the full new file text. In the app, Brad taps Import, pastes it, checks the preview and saves. Because it has the same `# Name`, it replaces the old version, and the new `version:` date shows on the card.

## Version 1 features

Version 1 has four screens: Library, Workout, Player and Import. Brad should be able to start a session in two taps from opening the app.

**Library (home)**

- Workouts grouped under Mobility and Strength. Strength shows "Nothing here yet" until a strength workout is imported.
- Each card shows the name, the estimated time worked out from the file, the number of exercises, and the version date.
- An Import button, plus a Settings link.

**Workout**

- The exercise list, with what to do for each one, read straight from the file.
- A large Start button.
- Delete workout, with a confirmation step.

> **Change, 1 Dec 2026:** no rest periods and no auto-start. After each set, side or exercise finishes, the app shows what's next with a big Start button and waits. Tapping Start runs the 5 sec get-ready countdown, then the hold or rep set. This includes side switches. The header's `rest:` and `switch:` lines are still accepted but not used.

**Change, 23 Dec 2026:** rep sets no longer get the get-ready countdown. Tapping Start goes straight to the reps screen. Timed holds still count down first.

**Player.** The app turns the workout into a list of steps, then plays them in order:

1. **Get ready:** before each timed hold, a countdown from the `ready:` time shows the exercise name and side.
2. **Hold:** a big countdown. It beeps at 3, 2 and 1 and vibrates, then gives a long beep and vibration at zero and moves on by itself.
3. **Reps:** shows the set, the rep target and a large Done button. It waits for the tap.
4. **Switch side:** "Switch to right" with the `switch:` countdown, then carries on.
5. **Rest:** a countdown between sets, which can be skipped. It shows what comes next.

Always on screen while a session is playing:

- the exercise name, side, and which set it is ("Set 1 of 2")
- the cue text, which can be collapsed
- the next step
- total time so far, with a quiet marker at 10:00 that says "10 minutes. Counts in full."
- Pause/Resume, Back one step, Skip step, and End

The screen stays on for the whole session.

**Finish:** shows the total time and a Done button. Nothing is logged.

**Import**

- A big paste box and a "Choose file" option for a .txt file.
- A preview of the parsed workout before saving. Errors are shown with the line number.
- Saving a workout with a name that already exists replaces it, after a "Replace existing?" check.
- The current mobility routine is built in, so the app is useful on first open.

**Settings:** sound on or off, vibration on or off, and a beep volume test button.

**Look and feel:** solid and plain, not shiny. It uses high-contrast type you can read from the floor 2 m away, a dark theme by default, and buttons big enough to hit mid-stretch. There's no confetti, streaks or badges, and no gradients or cartoon icons.

## Later: strength mode

Strength is on hold until January, so none of this gets built now. The parser and player should be built so it can be added without a rewrite.

- **Format:** `do: 3 x 8 @ 20kg`, with a longer default rest such as `rest: 90s`. The parser should already accept `@ weight` and keep it, even though version 1 ignores it.
- **Player:** the rep screen gains a field to adjust the weight actually used, and the rest timer matters more.
- **The one thing that needs storage:** showing "last time: 3 x 8 @ 20kg" so weights can go up gradually. That brings back a small history of weights per exercise, kept on the phone only.

This needs to be decided when strength starts: whether the app or the Health project suggests the next weight.

## Build plan for Claude Code

Export this doc as Markdown and save it in a new repo as `SPEC.md`. Then ask Claude Code to build it in the stages below, checking each stage on the phone before starting the next.

1. **Shell and install.** Set up the repo with `index.html`, the manifest, an icon, the service worker and GitHub Pages. Done when the app installs on the phone and opens in flight mode.
2. **Parser.** Turn workout text into a list of steps. Write unit tests that use the appendix file and every row of the `do:` table, plus bad input. Done when the tests pass.
3. **Library, Workout and Import screens.** Save workouts to the browser's storage. Build in the default mobility workout.
4. **Player engine.** Build a simple state machine over the step list. Timers must work from timestamps, not by counting ticks, so pausing, throttling or a slow phone can't make them drift.
5. **Cues.** Add beeps (Web Audio), vibration and the wake lock, and get the lock back when the app regains focus.
6. **Polish.** Settings, the 10-minute marker and the look and feel pass.

**Acceptance checks, run on the phone**

- [ ] Installs from Chrome and opens full screen
- [ ] Works with no signal after the first load
- [ ] Pasting the appendix file shows a correct preview, and the estimated time is 15 to 19 min
- [ ] Running the whole routine never needs a touch except Done on rep sets
- [ ] A 40 sec hold lands within 1 sec of a stopwatch
- [ ] The screen doesn't sleep during a 12 min session
- [ ] Beeps and vibration fire at 3, 2, 1 and at zero
- [ ] Pause for 2 min, then resume: the timer carries on from where it stopped
- [ ] Importing an edited version with the same name replaces the old one
- [ ] A broken file shows the line number and saves nothing

## Appendix: current mobility workout

This is the first workout to build in and test against. It matches the [Mobility Routine](https://claude.ai/artifact/PXnyKcnFzPJbtS2zynTQ33) doc as updated on 23 Dec 2026. When the routine changes, this block gets updated too.

```
# Mobility Routine — Hips, Glutes and Back
type: mobility
version: 2026-12-23
ready: 5s

## Cat-cow
do: 8 reps
cue: On hands and knees, slowly round your back up, then let it sag down.
cue: Slow and easy; it's a warm-up for the spine.

## Lying knee rocks
do: 10 reps
cue: One rep is a rock to both sides, so 10 each way.
cue: Lie on your back, knees bent, feet flat and together.
cue: Let both knees drift slowly to one side, then the other, keeping your shoulders on the floor.
cue: Go only as far as is comfortable for your lower back.

## Open book (upper-back rotation)
do: 8 reps each side
cue: Lie on your side, knees bent to 90° and stacked, arms straight out in front with palms together.
cue: Keep your knees together and down, then sweep your top arm over to the other side, following your hand with your eyes.
cue: Pause 2–3 sec, breathe out, and come back. Do one side, then roll over.
cue: The rotation should come from your upper back, not from your knees lifting.

## Figure-4 stretch
do: 45s each side
cue: On your back, cross one ankle over the opposite knee and pull that knee towards your chest.

## Adductor rock-back (groin)
do: 8 reps each side
cue: On hands and knees, straighten one leg out to the side, foot flat, toes pointing forward.
cue: Keep your back flat and slowly rock your hips back towards your heels until you feel it along the inner thigh, then rock forward again.
cue: If it pulls behind the knee, bend that knee a little.

## Child's pose with side reach
do: 30s each side
cue: Kneel, sit back on your heels and reach your arms forward.
cue: Walk both hands to one side until you feel a stretch down the opposite side of your back, breathe, then swap.

## Half-kneeling hip flexor stretch
do: 2 x 40s each side
cue: Kneel on one knee (towel under it), other foot in front like a lunge.
cue: Tuck your tailbone under and squeeze the glute on the kneeling side, then shift forward only until you feel it at the front of that hip.
cue: Don't arch your lower back. Swap sides.

## Nerve floss (seated slider)
do: 12 reps each leg
cue: This replaces hamstring stretching. Sit upright on a chair or bench.
cue: Straighten one knee and pull your toes towards you while you tip your head back to look up.
cue: Then bend the knee, point your toes and tuck your chin down. Move smoothly, about a second each way.
cue: Aim for mild tension at most, never a zing. If a physio has given you a different version, use theirs.

## Ankle rocks, knee to wall
do: 15 reps each side
cue: Stand facing a wall, one foot a few centimetres back from it.
cue: Bend that knee towards the wall, keeping your heel down and your knee in line with your toes, then come back.
cue: Move the foot further back as it gets easier.

## Supported deep squat
do: 1 x 1m
cue: 1 min total. Pause the timer if you want to split it into a few goes.
cue: Hold a bench or door frame and sink into a squat as low as is comfortable, using your arms to take some of the weight.
cue: Breathe and shift gently side to side. Heels can lift or rest on a folded towel.

## Wall slides
do: 10 reps
cue: Stand with your back against a wall, elbows bent and the backs of your arms on or near it.
cue: Slide your arms slowly up, then down.
cue: Keep your ribs down and don't arch your lower back.

## Single-leg balance
do: 45s each side
cue: Stand on one leg next to a wall or bench you can grab.
cue: Keep your hips level and your standing knee soft. Your foot can touch down and go again.
```
