# Playtest — 2026-08-07, branch `feat/camera-world-ux`

Played in a real headed Chromium against a **frozen** dev server on :5177 (Vite
with `hmr: false` + `watch.ignored`, config outside the repo). The working tree
was being edited by other agents throughout — the first attempt reloaded the
page every ~10 s and once served an `App.tsx` that threw
`buyableCatalog is not defined`. **Neither of those is reported below**; the
freeze was taken at a moment the tree loaded cleanly, and every finding was
re-checked against a fresh boot of that same frozen bundle.

Played in Spanish, day theme and night theme, 700–1440 px wide. Roughly six
sim-days across five separate lives. Machine was not idle (other agents
running), so **treat every fps number as a floor, not a measurement**.

Ranked by how much it would bother the owner.

---

## 1 · BROKEN — five neighbours turn into invisible statues on day one, for ever

**Confidence: certain. Reproduced 4/4 times, always the same five people.**

Repro, from a completely fresh boot, no debug calls, no clock jumps:

1. Create a sim, press play, leave it alone at speed 3.
2. At **14:00–14:10 on day 1** the `actionFailed` stream flips from silent to
   `FAILED __go_here (no-path)` roughly **three times per tick**, permanently
   (measured: 192–198 of the 200-entry `__simperEvents` buffer are that one
   line, at every sample, for the next three sim-days).
3. Five residents freeze at byte-identical coordinates and never move again:

   | resident | position | state |
   | --- | --- | --- |
   | Julio Benítez | (-22.31, 32.58) | `__go_here/moving`, `walking=false` |
   | Beatriz Escobar | (51.31, -26.00) | idem |
   | Mario Juárez | (-70.00, -17.94) | idem |
   | Ernesto Maidana | (26.00, 49.21) | idem |
   | Rosana Núñez | (14.91, 25.91) | idem |

   Checked at 15:39 and again at 20:56 after `runMinutes(300)`: coordinates
   identical to two decimal places. They are in phase `moving` with **no
   `Movement` component**, so `tickMovement` has nothing to do and the action
   can never complete — their queue is never empty again, so they never work,
   never eat, never sleep. They will stand there until they starve.

4. **They are also invisible.** `docs/shots/pt-62-julio.png`: camera settled six
   seconds on Julio Benítez's own coordinates, 15:28, broad daylight. Two sims
   are in frame. `screenPosAt` puts Nélida Álvarez at (583, 282) — she is drawn,
   standing on the verge. It puts Julio at (715, 424) — dead centre of the
   picture — and there is nothing there but tarmac. Same result for Mario Juárez
   at noon (`pt-34-mario-invisible.png`): the camera is pointed at him and the
   junction is empty.

**Where to look.** `SimWorld.listSims` line ~570 sets
`driving: current?.driveStage === 'driving'`, `SimsView` filters on `!driving`,
and `tickActions` line 1876 is `if (action.driveStage === 'driving') return //
the car system moves us`. A trip whose car never picks it up leaves the rider in
`driving` for ever: no `Movement`, no rendering, no queue progress. **That is the
same landmine as `atWork` and `dormant`, a third time** — GOTCHAS says "if a sim
should not be seen, it is because they are somewhere else, not because they are
invisible where they stand", and `driving` is still in the filter.

I did not prove the car link (there is no debug for `driveStage`); everything
above the "where to look" paragraph is measured, that paragraph is a hypothesis.

---

## 2 · BROKEN — half the village goes to bed at lunchtime

**Confidence: certain. Every run, and it is why the town looks dead.**

Clean boot, speed 3, censused every ~25 sim-minutes with `getSims()`:

| clock | sims asleep (of 52) | sims `atWork` |
| --- | --- | --- |
| 10:07 | 0 | 9 |
| 11:20 | 4 | 9 |
| 11:46 | 14 | 9 |
| 12:11 | 19 | 9 |
| 12:58 | 22 | 9 |
| 13:43 | 23 | 9 |

Twenty-three adults in bed at a quarter to two in the afternoon. The player's own
sim does it too, and it is the single most annoying thing about playing: on four
separate lives my sim went to bed at **10:40, 12:52, 13:26 and 14:13** on day
one, with energy in the 60s, and slept three to four hours each time. On the very
first life I created a sim at 08:07 and by 10:40 he was asleep; I lost the whole
morning of the game to it. Screenshot `pt-47-construir.png` (12:52, "▶ Dormir").

It also explains what the owner will see if he zooms out: `pt-36-pueblo-0800.png`
and `pt-31-aserradero.png` — a village where nothing is happening.

Only **8–9 of 52** are ever at work at once, which is correct for the roster, but
it means a workplace usually holds one person. The sawmill at 09:29 on a Monday
has exactly one worker in it (`pt-59-aserradero-turno.png`).

---

## 3 · BROKEN — a shift's toilet break is a 70-metre round trip past the toilet

**Confidence: high. One fully-traced instance, exact numbers.**

Player sim, Yard Hand, on shift at the sawmill, working at (23.0, -80.7):

- 08:21 queues `use-toilet` and sets off **north up Ruta 12**
- 08:27 (29.6, -60.8) · 08:31 (29.9, -49.0) · 08:36 (29.9, -37.0)
- 08:41 (20.1, -39.6) · 08:45 arrives at **(16.8, -45.6)** and uses it
- 08:50 sets off back · 09:14 resumes work at the lumber

That is **50 sim-minutes of a nine-hour shift spent walking to a lavatory**, and
the destination is in another building. The sawmill's own toilet is at
**(21.75, -87.65) — 7.1 m from where he was standing** (measured with
`getObjects()`; the one he walked to is 35.6 m away). You can see the sawmill's
toilet and washbasin in `pt-30-turno-1.png`, top of the frame.

F3 put a lavatory in every workplace and `tickShift` hands the tick back to
autonomy for exactly this — but autonomy is picking a toilet on the far side of
town. Whatever `freeStation` does for work stations (only inside the workplace)
is not being done for the break.

Related, same screenshot: **the sawmill's toilet and washbasin stand in the open
workshop against the back wall, with the partition to one side of them, not
around them.** That is the owner's original complaint about the classroom, moved
to a different building.

---

## 4 · BROKEN — emergencies are never worked and the banner never clears

**Confidence: high. Three separate incidents, three separate lives.**

An injury incident appeared on day 1 at 14:21 and the banner
"🚑 ¡Hay alguien lastimado!" was still on screen a full sim-day later, through a
save and a page reload. Measured with `getEmergencies()`:

- `{kind:"injury", x:9.45, z:34.95, workLeft:25}` — unchanged over 120 sim-min.
- A second one, `x:-2.95, z:52.75, workLeft:25` — **unchanged over 180 sim-min**,
  with two residents standing within 12 m of it the whole time (one idle with an
  empty queue, one asleep).

`workLeft` never moves off its initial value, so no responder ever reaches the
scene. The player-visible result is a red alert pinned to the top of the screen
for the rest of the game, with a progress meter permanently at 0 %.

---

## 5 · BROKEN (layout) — the action queue runs underneath the toolbar

**Confidence: certain. Measured, and it happens unprompted.**

Queue three or more actions and the centred action-queue bar grows into the
top-right toolbar. Measured with four queued: queue box `x 506 → 934`, toolbar
box `x 799 → 1428`, **135 px of overlap**, and the toolbar is on top, so the
third chip reads "L" and cannot be clicked or cancelled.
`docs/shots/pt-21-cola-vs-toolbar.png`.

This is not a contrived case — it happened by itself in `pt-20-alerta-crop.png`
("Comer" half-eaten by *ajustes*) and again in `pt-62-julio.png` ("Maratón de…"
clipped) while autonomy was just running.

`e2e/g1-ui.spec.ts` cannot see it: it only checks `[data-toolbar-item]` boxes
against **each other**. I ran the same intersection test at 700 px wide and it
passed while the screen looked like `pt-45-angosto-700.png` (below).

---

## 6 · BROKEN (layout) — the UI falls apart below ~900 px

**Confidence: certain.** `docs/shots/pt-45-angosto-700.png`, 700 × 640, day theme:

- the **zoom rail is floating in the middle of the scene**, on top of the house,
  instead of on the right edge;
- the *vínculos* panel is **clipped off the right edge** — you can't read it;
- the needs panel runs off the bottom (the *Social* meter is cut in half) and
  overlaps the clock bar, which has wrapped onto two lines;
- the alert banner sits on top of the *vínculos* panel;
- the toolbar covers the debug HUD.

A laptop at 1280 or 1366 is fine; this only bites on a small window, but "resize
the browser" is a thing people do.

---

## 7 · CONFUSING — there is no way to choose a job, and you have to buy a Ƶ1,100 computer to get one at all

**Confidence: certain (read the content and played it).**

The schedule panel says *"Nada te ocupa el tiempo. Conseguí trabajo y eso
cambia."* and does not say how. The only route in the game is:

1. notice you need a **computer** (the starter lot has none),
2. spend **Ƶ1,100** of your Ƶ4,000 on one and find a table to put it on,
3. click it → *Buscar trabajo*, which calls `assignCareer(sim)` **with no career
   id** — you get a random one of the twelve.

I wanted the sawmill like the owner did. I got *Camillero* (clinic) — and when I
did the whole thing again on a fresh life I got **Camillero again**, because the
pick comes out of the seeded `Rng`. So on a given world you effectively get one
job, chosen for you, and rerolling doesn't obviously help.

Two follow-on annoyances:

- The moment the job lands you are given the **"Faltó al trabajo"** moodlet and
  −10 performance, because it is past `startHour + 2` (`tickCareers`). Your first
  minute as an employee is a penalty for a shift that did not exist yet.
- The agenda shows *Camillero 07:00–16:00 · lun mar mié jue **sáb***. That is
  correct against `careers.ts` (`workDays: [0,1,2,3,5]`), but "the clinic is shut
  on Fridays and open on Saturdays" reads like a bug to a player.

`docs/shots/pt-22-menu-compu.png`, `pt-24-agenda-con-trabajo.png`.

---

## 8 · LOOKS CHEAP — the town-wide view has no cars, no furniture and no people

**Confidence: certain.** `docs/shots/pt-36-pueblo-0800.png` — 08:05 on a Monday,
the whole village in frame, 73 fps.

`getRenderStats().drawn` at that camera has **no `objects` group at all** (0
meshes) against 446 at an indoor zoom. The 46 m `CulledObject` distance means
that from the town view **every car in the village disappears**, along with every
bench, bin, sign and stick of furniture. The people are drawn (168–218 meshes)
but at 150 m they are two or three pixels.

The result is that the picture a player takes when he wants to look at his
village is: an empty grid of roads and eighteen roofless boxes with nothing in
them and nobody on the streets. It is the most "juego barato" frame in the game
and it is the default one. Turning walls to *enteras* helps enormously
(`pt-14-town-walls-full.png` — pitched terracotta roofs, and it genuinely looks
like a village) but the default is *cortadas*, i.e. roofless.

Smaller things in the same frames:

- **Cars park on the lawn.** `pt-39-auto-home3.png` — home-3's hatchback is
  parked entirely on the grass verge between the house and the kerb, beside a
  streetlight, with no drive or hard standing drawn. In
  `pt-59-aserradero-turno.png` a car straddles the kerb, half on the carriageway
  and half on the grass. (No car was on a doorstep — that fix held.)
- The car model has **no windows, no lights, no plate** — two boxes and four
  wheels. At the zoom where you actually look at a car it reads as a placeholder.
- **No building has a window or a door drawn on its outside.** The school from
  outside is a mustard-yellow slab filling half the screen
  (`pt-58-escuela-clase.png`, `pt-31-aserradero.png`).
- At night (`pt-37-pueblo-0300.png`) **streetlights cast no pool of light** —
  they are white pinpricks — and exactly one building in the village is lit from
  inside (the player's). Forty people live in the dark ones.
- Six or more small **red-brown slabs lie flat in the outlying fields**, next to
  small pale-blue discs. They are not placed objects (`getObjects()` knows
  nothing at those coordinates) so they come from `TownView`. Whatever they are
  meant to be, they read as dropped planks. Visible in
  `pt-36-pueblo-0800.png` (≈1160,573 and 1245,606) and `pt-58-escuela-clase.png`
  (≈1155,140).

---

## 9 · LOOKS CHEAP — the workshops are mostly bare floor

**Confidence: certain.** `pt-59-aserradero-turno.png`: the sawmill is a large
partitioned building containing two saw benches, a log stack, a lumber rack, a
red crate and a bench. The right-hand third of it is **completely empty floor**.
`pt-31-aserradero.png` (the working shot) is better but still mostly boards.

BACKLOG already carries this ("the dairy and the sawmill read as mostly empty
floor") — recording that it is still true, and that it is worse than that note
suggests: an entire room with nothing in it.

---

## 10 · Smaller things

- **Every chrome button is drawn, looks enabled, and is dead on the character
  creation screen.** `document.elementFromPoint` at the centre of
  `settings-toggle`, `build-toggle`, `speed-2`, `zoom-in` all return
  `DIV.ui-scrim[creation-screen]`. The practical consequence: **the game boots in
  English and you cannot reach the language switch until you have named your
  sim.** The owner plays in Spanish. `pt-03-created-en.png`.
- **A catalogue name is hard-clipped mid-word**, no ellipsis: "Teléfono de pared
  Chatterbox (econón". `pt-11-comprar-es.png`.
- **The alert banner's progress meter reads as an empty unlabelled button** next
  to the word "ir". At 0 % it is a dark pill with nothing in it.
  `pt-20-alerta-crop.png`.
- **Changing the graphics preset blanks the whole scene for a frame or two.** I
  caught one screenshot of a completely empty pale-blue viewport 40 s into a new
  game, immediately after `adaptQuality` stepped high → medium (the Canvas
  remount). The next frame was fine. A player will read it as a crash.
- **The delete tool needs a very precise click.** Five attempts missed (three
  clicks at different heights on the wall line, two drags — and a drag with the
  delete tool selected **pans the camera** instead of erasing). The sixth,
  aimed at a segment centre, worked. Not broken, but unforgiving.
- **The autosave slot can advertise a later time than your current game.** After
  loading slot 1 the save menu showed *slot 1 · día 1 14:36* and *autoguardado ·
  día 1 20:48* — the autosave is from a previous life and looks newer.

---

## What actually works — and these are real

- **Work is varied and visible.** F1's claim lands. Over five sim-hours of a
  clean run I logged `stack-timber`, `sort-lumber`, `sharpen-tools`,
  `press-bricks`, `fire-kiln`, `rack-bricks`, `load-pallets`, `stock-shelves`,
  `serve-customers`, `update-register`, `see-patient`, `run-samples`,
  `restock-medicine`, `file-paperwork`, `attend-public`, `post-notices`,
  `teach-lesson`, `mark-books`, `sort-parts`, `arrest`. My own sim's shift went
  `stack-timber` → toilet → `sort-lumber` → `stack-timber` and I watched him
  carry a log across the mill (`pt-30-turno-1.png`). **Nobody vanished at work.**
- **The school is the best thing in the build.** 09:25 Monday: teacher at the
  blackboard, fifteen children at fifteen different desks, sixteen sims in the
  building. `pt-58-escuela-clase.png`. The one-child-at-a-time bug is gone.
- **The commute works.** 07:03 out the front door, on foot across the whole map,
  clocked in at the sawmill at 07:42. No doorway pile-ups anywhere I watched.
- **Spanish is genuinely good** and complete across every panel I opened —
  settings, agenda, vínculos, saves, buy, build, interaction menus, moodlets,
  object names. "Doomscrollear toda la noche", "Jugar jueguitos", "Conseguí
  trabajo y eso cambia", "¿Quién se muda a la casita?". Nothing in English leaked
  through.
- **The toolbar collision the owner hit is fixed** — six chips, no intersections,
  in both locales at 1440 px.
- **Autonomy handles a crisis properly.** Set hunger to 4 and bladder to 3: the
  sim went toilet → cook → sit → eat and hunger went 0 → 70 in about 25
  sim-minutes, unprompted.
- **Save / reload / load is solid.** Saved at 14:36, reloaded the page, loaded
  from the creation screen: day 1 14:40, 35 walls (including one I had built and
  one I had deleted), 645 objects, 52 sims, sim back in his bed.
  `pt-54-cargado.png`.
- **The camera stays where you put it.** Zoomed to the far stop and left it: the
  camera read (117.6, 92.4, 117.6) minutes later, across a graphics-preset
  change. Stage H's fix holds.
- **Performance is fine on this machine even with other agents running.**
  Town-wide 54–73 fps (434–468 draw calls, 28 k triangles); the player's lot
  50–71; inside the school 30–46; the dairy 32. Buy mode dipped to 33 with the
  catalogue open. The one "fps 6" and one "fps 2" I saw were single frames during
  a Canvas remount and while paused.
- **Both themes are legible** and the day theme looks good
  (`pt-42-tema-dia-agenda.png`). Build mode reads well and auto-pauses
  (`pt-47-construir.png`).

---

## Method notes for whoever repeats this

- Drive a headed browser against a **frozen** Vite (`hmr:false`,
  `watch.ignored:['**']`) or other agents' saves will reload the page under you
  mid-observation. Restart the server to pick up new source.
- `setTimeOfDay` **backwards** poisons the day: `tickCareers` has already written
  `lastWorkedDay`, so the sim will never clock in and the school empties. I wasted
  two runs on that and nearly reported it as a bug. Roll the clock forward with
  `runMinutes`, or just wait.
- `queueByDefId` only sees `STARTER_LOT` objects — it cannot address anything you
  bought. Click the object in the world instead.
- There is an NPC called **Kevin Maidana**. `getSims().find(s =>
  s.name.startsWith('Kevin'))` is not your sim.
