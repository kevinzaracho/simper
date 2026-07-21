# @simper/core

The simulation heart of SIMPER: a small custom ECS (entities, components, systems)
plus, over time, the fixed-timestep loop, clock/calendar, seeded RNG service and the
typed event bus.

**Hard rule:** this package must run fully headless. It has ZERO dependencies on
three.js, React, the DOM, or anything rendering-related. All game logic lives here
(or in sibling headless packages) so it can be driven by tests without a browser.
