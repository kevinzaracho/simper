# Changelog

All notable changes to SIMPER are documented here. Format loosely follows
[Keep a Changelog](https://keepachangelog.com/); milestones from SIMPER.md act as
release anchors.

## [Unreleased]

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
