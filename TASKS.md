# Royal Felt Poker - Verified Work

## Phase 1 - Critical fixes

- [x] Remove frontend parse error in `renderer.js`.
- [x] Keep each `game:state` private per socket; do not broadcast a public state over it.
- [x] Keep deck order server-side.
- [x] Require the big blind to act after a raise/all-in.
- [x] Resolve betting completion, short all-in and raise reopening.
- [x] Build side pots and evaluate winners separately for each pot.
- [x] Refund unmatched excess and split tied pots.
- [x] Settle fold/showdown once, publish results and clear turn state.
- [x] Rotate dealer and auto-start the next hand after five seconds.

## Phase 2 - Multiplayer corrections

- [x] Require connected, ready players before start.
- [x] Transfer room ownership and defer in-hand removal without shifting active indexes.
- [x] Reconnect with the session token within 60 seconds and return current private state.
- [x] Validate gameId, handId and stateVersion on client actions.
- [x] Deduplicate action IDs.
- [x] Publish turn deadline from the server and render the countdown ring.
- [x] Auto-check/fold on timeout; isolate timers and state per room.
- [x] Add an owner-controlled replay after Game Over.
- [ ] Add long-running Bot policy and multi-room stress tests.

## Phase 3 - GSAP and rendering

- [x] Serve GSAP locally and replace invalid geometry API usage with real DOM geometry.
- [x] Preserve table DOM nodes across state updates.
- [x] Add animation queue, cancellation and reduced-motion handling.
- [x] Implement deal, shuffle, card reveal, chip movement, fold, all-in, showdown and winner effects.
- [x] Exercise browser card dealing/reveal through a two-context Playwright hand.
- [ ] Visually verify every chip/fold/winner animation at multiple viewport sizes.

## Phase 4 - Validation

- [x] Unit tests for 2–6 seats, hand ranks, wheel straight and turn legality.
- [x] Regression tests for side pots, split pots, refunds, short all-in, fold and chip conservation.
- [x] Socket tests for privacy, reconnect, duplicate/stale actions, timeout, room isolation and full-hand flow.
- [x] Test automatic next hand/dealer rotation over Socket.IO.
- [x] Simulate 1,000 complete hands with chip conservation assertions.
- [x] Playwright with two isolated browser contexts; assert private cards, full hand, assets and no browser console errors.
- [ ] Add additional stress/load tests and cover Bot policy edge cases.

## Phase 5 - Deployment

- [x] Inspect `package.json`, `render.yaml`, same-origin Socket.IO and `/health`.
- [x] Verify local card asset set includes all 52 cards and `back.svg`.
- [x] Verify application startup and health endpoint locally.
- [ ] Perform a real Render deployment (not authorized/requested in this task).
