# Changelog

All notable changes to SIMPER are documented here. Format loosely follows
[Keep a Changelog](https://keepachangelog.com/); milestones from SIMPER.md act as
release anchors.

## [Unreleased]

### M1 — Engine Core

- `@simper/core`: `FixedLoop` (fixed 20Hz timestep, pause/x1/x2/x3, interpolation
  alpha, capped catch-up), `SimClock` + calendar (day/season/year, epsilon-guarded
  boundaries), seeded `Rng` service (mulberry32 + independent forks).
- `@simper/content`: calendar balance — 1 real second = 1 sim minute at x1.
- `@simper/procgen`: deterministic `scatterPoints` (exclusion rects, min spacing).
- `@simper/renderer`: `CameraRig` (damped orbit/pan/zoom + orthographic toggle),
  keyframed day/night `computeSunState` (sun path, sky/fog/ambient color ramps),
  M1 test lot (terrain + path, procedural gabled house shell, instanced trees with
  per-instance canopy colors), lighting pass v1 (N8AO, SMAA, vignette, grading).
- `@simper/ui`: `TimeControls` (clock, calendar, speed buttons), `CameraToggle`,
  fps readout in `DebugHud`.
- App: `SimDriver` advances the loop from R3F frames and throttles Zustand
  snapshots; dev `window.__simper` hooks for tests; E2E covers speed controls,
  clock, day/night luminance, ortho toggle and a headed 60fps perf check.

### M0 — Bootstrap

- Monorepo scaffolded: pnpm workspaces + Turborepo, strict TypeScript, ESLint flat
  config + Prettier, `pnpm check` = typecheck + tests + lint.
- `@simper/core`: minimal custom ECS (entities, typed components, ordered systems,
  fixed-dt `tick`) running fully headless, plus canonical 20 ticks/s constants.
- Package skeletons with real seed logic + tests: content, nav, save, procgen,
  audio, testkit, renderer (palette tokens), ui (DebugHud).
- `apps/game`: Vite + R3F canvas with lit pastel bootstrap scene (soft shadows,
  OrbitControls) and a Zustand-bridged debug HUD showing live ECS ticks.
- Playwright E2E smoke test (boot, tick assertion, click, screenshot) and a
  standalone screenshot capture tool (`pnpm screenshot`).
