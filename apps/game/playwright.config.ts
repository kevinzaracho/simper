import { defineConfig, devices } from '@playwright/test'

/** The two specs that measure frame rate, and must never measure each other. */
const PERF = /.*-perf\.spec\.ts/

export default defineConfig({
  testDir: './e2e',
  /**
   * The default budget, sized on the measured suite rather than on a round
   * number. At `workers: 2` on this host the slowest spec without an override
   * of its own is 35 s (`m1-engine > pause stops the simulation`); 90 s is
   * comfortably clear of it and tight enough that a spec doubling in cost shows
   * up as a failure rather than as a slower green run.
   */
  timeout: 90_000,
  workers: 2,
  use: {
    baseURL: 'http://localhost:5199',
    trace: 'retain-on-failure',
    /**
     * **The single most expensive line in this repository, and it is one word.**
     *
     * Playwright's default headless browser is `chromium-headless-shell`, which
     * has no GPU process at all: WebGL falls back to SwiftShader and the scene
     * is rasterised on the same four cores that are running the sim. Measured on
     * this host, whole suite, `--workers=1`:
     *
     * | | headless shell | `channel: 'chromium'` |
     * | --- | --- | --- |
     * | median frame (rAF→rAF) | 183 ms | **17 ms** |
     * | one `page.evaluate` round trip | ~700 ms | **~15 ms** |
     * | boot, `goto` → needs panel | 14.0 s | **5.5 s** |
     *
     * `channel: 'chromium'` runs the full browser in `--headless=new`, which
     * keeps its GPU process — here that is `ANGLE (AMD, Radeon RX550/550 Series,
     * D3D11)`, the owner's actual card. Nothing else changed: same browser
     * build, same viewport, same specs.
     *
     * Two consequences worth knowing before touching this:
     *
     * 1. **The suite now runs the code a player runs.** `isSoftwareRenderer` is
     *    false, so postprocessing is live, the drawing buffer is full resolution
     *    again (`SOFTWARE_BUFFER_SCALE` no longer applies) and `adaptQuality` is
     *    no longer disabled — the preset steps `high → medium` a few seconds
     *    into most specs, which remounts the Canvas exactly once. That remount
     *    used to break twenty-four specs; the `lastView` rig from stage H is
     *    what makes it survivable, so if this ever regresses, look there first.
     * 2. **On a machine with no GPU this degrades quietly rather than failing.**
     *    Chromium falls back to SwiftShader and `--enable-unsafe-swiftshader`
     *    keeps WebGL working, i.e. exactly the old behaviour at the old speed.
     */
    channel: 'chromium',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: PERF,
      // viewport AFTER the device spread — devices would reset it to 1280x720
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    /**
     * The frame-rate specs, one at a time — the long-standing P1, closed.
     *
     * The suite was believed not to survive `workers: 2` at all ("two headed
     * GPU contexts starve each other"). Measured now: at `workers: 2` the whole
     * suite is green **except** `m8-perf`, and `m8-perf` is red for precisely
     * the reason the folklore names — it was scheduled alongside `m1-perf`, the
     * only other test holding a headed GPU context, and reported 42 fps after
     * stepping the preset all the way down to `low`. Every other spec in the
     * suite tolerates a neighbour; a spec whose assertion *is* the frame rate
     * cannot share a card with another one.
     *
     * `workers: 1` on this project is the cap Playwright added for exactly this
     * (`testProject.workers`, global limit still 2), so the two perf specs never
     * overlap each other while the rest of the suite keeps both workers busy.
     * No `dependencies` on purpose: a dependency failing **skips** its dependents,
     * and a perf spec silently skipped because something unrelated went red is a
     * hole in the suite, not a scheduling nicety.
     */
    {
      name: 'perf',
      testMatch: PERF,
      workers: 1,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: 'pnpm exec vite --port 5199 --strictPort',
    url: 'http://localhost:5199',
    reuseExistingServer: true,
    timeout: 30_000,
  },
})
