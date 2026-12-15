# Sudoku: Ninth Horizon — Requirements and Roadmap

This document is the working product brief and handoff for future contributors
and AI agents. It records the agreed direction, implementation ideas, current
repository facts, and decisions that still need confirmation. Treat proposals
as recommendations rather than implemented behavior unless the code already
provides it.

## Product vision

Build a modern, responsive Sudoku app that runs as a static website. Players
can request puzzles within a difficulty range, solve them manually, and choose
between different play styles. The Sudoku engine should support configurable
board sizes and rectangular regions, and be modular enough to compare and
replace solving, solution-counting, and difficulty algorithms.

## Requirements

### Puzzle engine

- Generate a Sudoku that matches a user-selected difficulty range.
- Make board dimensions and region geometry part of each puzzle's
  configuration, not constants in the model or algorithms. A standard puzzle
  variant has an `N×N` board, `N` regions per row and column, rectangular
  regions of `regionRows×regionColumns`, and values `1..N`; require
  `regionRows * regionColumns === N`.
- Initially target these variants:
  - `6×6` with `2×3` regions and values `1..6`.
  - `9×9` with `3×3` regions and values `1..9`.
  - `12×12` with `3×4` regions and values `1..12`.
    The region dimensions are expressed as rows by columns. Keep the model
    generic enough to add other valid factor pairs later.
- Treat the variant as explicit metadata wherever needed: validation,
  solving, counting, generation, difficulty evaluation, play state, UI,
  benchmarks, and export/import. Avoid assumptions such as nine values, 81
  cells, square boxes, or fixed-size candidate bitsets.
- Use a dimension-aware representation (for example integer values with zero
  for empty) and keep display/input symbols separate from solver values. The
  UI must handle multi-character labels such as `10`, `11`, and `12`.
- Keep puzzle generation, puzzle validation, solving, solution counting, and
  difficulty evaluation as separable responsibilities.
- Provide an algorithm interface for each of these three experiment points:
  1. **Find a solution:** return any valid solution, or an explicit unsolvable
     result.
  2. **Count solutions up to a limit:** distinguish no solutions, exactly one,
     and multiple solutions. Searching only up to two is sufficient to detect
     uniqueness and avoids needless exhaustive enumeration.
  3. **Evaluate difficulty:** assign a score/category using a selectable
     strategy.
- Make strategies selectable through typed options or a registry, so
  algorithms can be exchanged independently in tests and benchmarks. Avoid
  coupling the UI to a particular implementation.
- Include a straightforward recursive backtracking solver as a correctness
  baseline. Possible later variants include minimum-remaining-values (MRV)
  cell selection, constraint propagation, and exact-cover/Dancing Links.
- Prefer generating puzzles with a unique solution. Validate generated
  puzzles with the solution-counting interface.
- Keep an internal numeric difficulty scale and present the user with these
  labels: **Very easy, Easy, Medium, Hard, Very hard, Extreme, Ultimate**.
- Aim for a normalized evaluation that can be used across board variants.
  Record the strategy, version, and board variant with every score, and
  validate whether the normalization behaves meaningfully for each size.
  Difficulty ceilings may depend on the variant: for example, a small 6×6
  board may not have any puzzles that qualify as Hard or above.
- Provide an experiment/search mechanism that can generate and score
  candidates with selectable algorithms, then report the best match for a
  requested difficulty. Bound the search and report when no suitable puzzle
  was found; do not silently label an out-of-range puzzle as a match.

### Manual play

- Present a clear board for the selected variant with selected-cell,
  row/column/region, and conflict states.
- Distinguish original clues from player-entered values visually and
  accessibly; do not rely on color alone.
- Support two entry modes:
  - **Notes / candidates:** add and remove pencil marks in a cell.
  - **Answer entry:** place or clear a value as the player's current answer.
- Make the board comfortable on phones, tablets, and desktop screens.
- Support keyboard navigation and number entry on devices with keyboards.
- For keyboard entry, allow multi-digit values (for example `10`) to be
  completed before checking the answer. Check the value when focus leaves the
  cell, or after three seconds without a key/edit in that cell, whichever
  comes first. Reset the idle timer after each edit. This gives feedback
  while the player is thinking without treating the first digit of `10` as a
  complete answer. A blur and timeout for the same value must produce only
  one check; a later re-entry is a new placement.
- Provide touch-friendly number entry on mobile and tablet.
- Number-pad/button input must provide one distinct button for every value
  from `1..N`, including `10`, `11`, and `12` on a 12×12 board.
- Adapt the board layout, region separators, number pad, and value labels to
  the selected size. Verify that 12×12 remains usable on small screens; allow
  scrolling or another deliberate responsive layout rather than shrinking
  cells until they are unusable.
- Keep input method selectable in settings. Candidate input approaches:
  - A persistent on-screen number pad is the simplest, most discoverable
    default and works well with touch and assistive technology.
  - Select a cell, then use a compact number toolbar or keypad.
  - An optional radial selector: select/press a cell, show a ring of digits,
    and choose a digit by moving toward its segment. Prototype this as an
    alternative, not the only input path; provide a keyboard/accessibility
    equivalent.
  - Explore long-press/context actions or a swipeable number strip only if
    usability testing shows a benefit.
- Keep given values immutable during normal play. Clearly show when a value
  or note was entered by the player and allow player values to be corrected.
- Provide an undo button for player actions. Before undoing, finalize any
  pending keyboard entry so its answer check is not bypassed. Undo restores
  board state but never refunds a heart already lost.

### Game modes

1. **Three-heart mode**
   - Start with three hearts.
   - In ordinary, unbranched play, every value that differs from the unique
     solution costs one heart, even if it causes no immediately visible
     row/column/region conflict. Re-entering the same wrong value as a new
     placement costs another heart.
   - For keyboard entry, assess the committed value when the player leaves
     the cell or after three seconds without an edit, whichever occurs first;
     do not check each digit as it is typed.
   - The heart deduction comes from comparing an entered value with the
     unique solution. Direct-conflict highlighting is a separate signal:
     do not charge a second heart merely because a wrong placement also
     creates a visible duplicate.
   - At zero hearts the round is lost and can be restarted.
   - Provide clear feedback for an incorrect placement.
2. **Relaxed mode**
   - No hearts and no error feedback while playing; players can make any number
     of mistakes.
3. **Hypothesis tree mode**
   - Let a player branch from the current state when unsure, trying different
     candidate values in separate child paths.
   - Preserve a shared parent state and branch-specific changes so siblings
     can be explored independently.
   - Let the player switch between leaves at any time and show the branch
     hierarchy/current path clearly.
   - Maintain one shared heart counter for the whole Sudoku, not a separate
     health pool per branch. A branch started with an incorrect hypothesis is
     speculative: do not check or deduct hearts for moves on it or its
     descendants. A node is heart-eligible only if its parent is eligible and
     the value chosen at this branch split matches the stored solution at that
     cell. On an eligible path, compare each committed value with the
     in-memory unique solution; each wrong placement costs one heart. An
     ordinary wrong entry does not change the path's eligibility for checking
     later entries. Switching branches does not create, restore, or duplicate
     hearts.
   - Show direct Sudoku rule conflicts independently from heart checking. For
     example, duplicate values in a row, column, or region should be
     highlighted even on a speculative branch where no heart checks run.
     Bold red text is one possible cue; also provide a non-color indicator
     and accessible description.
   - Automatically mark and filter leaves with direct conflicts (duplicate
     values in a row, column, or region). Do not automatically run a
     solver-based completion check to mark leaves; that would reveal which
     hypotheses are wrong before the player reasons them out.
   - Let the player manually mark a leaf as a conflict even when no direct
     duplicate is shown. Keep this manual mark distinct from an automatic
     direct-conflict mark. Validate this claim by comparing the leaf's fixed
     values with the in-memory unique solution, not by running a solver. A
     leaf that still agrees with the solution can still be completed, so
     marking it as a conflict is an incorrect claim. Record that mistake and,
     on a heart-eligible path, charge a heart. A leaf that disagrees with the
     unique solution has no completion and can be marked without penalty.

### Privacy, persistence, and portability

- Ship as a static client-side application; no login, backend, cookies, or
  analytics are planned.
- Do not automatically persist a game. Reloading or closing the page loses
  the current session.
- Add explicit export/import so a player can save a game and resume the exact
  state later. Export should include the puzzle, entries, notes, mode,
  settings relevant to the session, hypothesis tree, health, and active leaf.
- Use a versioned, validated file format. Reject malformed or unsupported
  imports with a visible error; do not trust arbitrary imported board state.
- Prefer not to include a hidden solution in the exported file. Recompute it
  from a unique puzzle on import for modes that need answer checking. If a
  future format does include the solution, document the spoiler/privacy trade
  off and validate it against the puzzle.

### Performance and quality

- Provide repeatable benchmarks to compare algorithms across representative
  puzzles and use cases.
- Track elapsed time and algorithm-specific work counters such as recursive
  nodes, backtracks, and propagation steps. Report solution status and
  difficulty score alongside measurements.
- Use a fixed puzzle corpus and deterministic seeds where possible. Separate
  noisy timing benchmarks from deterministic correctness tests; avoid brittle
  CI assertions based on wall-clock time.
- Add Playwright end-to-end tests for real user flows, including responsive
  viewports and touch/keyboard input.
- Design for keyboard accessibility, visible focus, screen-reader labels,
  and reduced reliance on color. Test alternate input modes for equivalent
  access.

## Architecture proposal

Start with clear TypeScript modules in the existing Angular app rather than
prematurely creating multiple packages. Keep the Sudoku core independent from
Angular and the DOM so it can run in unit tests, benchmarks, and later a Web
Worker.

Suggested boundaries (names are illustrative):

- **Domain/model:** variant metadata (size and region dimensions), board and
  cell types, puzzle validation, Sudoku rules, candidate calculation, game
  state, and result types. Keep region lookup and value bounds derived from
  the variant.
- **Solver strategies:** interfaces plus baseline backtracking and later
  alternatives. Expose a common option/result shape and work statistics.
- **Solution counter:** a separate limit-aware contract, even if the first
  implementation reuses the solver's search engine internally.
- **Difficulty strategies:** pluggable evaluator contract, score/category,
  strategy identifier/version, and explanatory metrics.
- **Generator:** create a solved grid for the selected variant, remove clues
  while preserving uniqueness, evaluate difficulty, and retry within a
  configured budget.
- **Play state:** pure state transitions for answer entry, notes, the
  game-wide heart counter, and hypothesis branches. Use the unique solution
  for answer checking on the solution-consistent path, while keeping branches
  started from an incorrect hypothesis exempt from heart penalties. Keep
  direct-conflict visualization independent of health. Keep undo history
  separate from heart penalties so undo cannot restore lost hearts. Keep UI
  rendering out of these transitions.
- **UI/features:** generator controls, board, number input, mode-specific
  panels, settings, and export/import.
- **Benchmark harness:** fixed datasets/seeds and machine-readable reports;
  keep performance instrumentation out of normal gameplay unless useful.

### Grid storage representation

Use two-dimensional row arrays as the canonical grid representation, with
`cells[row][column]` access and `{ row, column }` coordinates in domain APIs.
This directly represents the board and keeps row access natural; column and
region traversal still use loops and region-boundary logic. Validate both the
outer row count and each row's width.

The supported boards (initially sizes 6, 9, and 12) are small enough that
performance and memory are not meaningful reasons to prefer flat storage.
Solver implementations may derive or flatten data locally if measurements
show a benefit, but should not force the rest of the domain and UI to use flat
indexes.

Use typed discriminated results for invalid input, unsolvable puzzles,
multiple solutions, cancellation, and generation failure rather than
success-shaped fallbacks. Keep operations deterministic when given the same
input, options, and seed. If profiling shows expensive generation or analysis
blocking interaction, move that work to a Web Worker and support cancellation;
do not introduce worker complexity before it is needed.

An immutable state model with explicit reducer-like transitions is a good fit
for branching play and undo/redo. Angular signals can expose that state to the
UI; introduce a larger state-management dependency only if measured complexity
justifies it.

## First vertical slice (proposed)

The first vertical slice is a small, playable manual-Sudoku flow using bundled
fixture puzzles. It is not the generated-puzzle/difficulty-selection feature;
that depends on difficulty strategies and calibration, which are intentionally
later work.

### Scope

- Let the player open a bundled puzzle for one of the initial variants:
  6×6 (2×3), 9×9 (3×3), or 12×12 (3×4).
- Render the configured board and let the player enter answers and notes,
  using keyboard input or explicit value buttons.
- Keep clues locked and visually distinct from player entries. Keep the
  solution in runtime state but out of the visible UI and any exported data.
- Provide undo for player edits. Heart-based behavior, hypothesis trees,
  generation, difficulty selection, export/import, settings, and radial input
  are out of scope for this first slice.

### Acceptance criteria

1. The domain model and rules handle all three initial variants. Tests cover
   region geometry, value bounds, candidates, and direct conflicts for 6×6,
   9×9, and 12×12.
2. Each variant has at least one valid, uniquely solvable fixture. Solver tests
   find its solution and confirm uniqueness; the board UI never renders the
   solution as an answer key.
3. The player can select cells; enter, replace, and clear answers; switch to
   notes and edit them; and undo their latest board edit without changing
   givens.
4. All values `1..N` are available through buttons. Keyboard entry supports
   multi-digit values; checking occurs on cell blur or after three seconds
   without edits, whichever comes first. The same edit is checked only once.
5. The board remains usable at narrow mobile and desktop widths. Playwright
   smoke tests cover loading a fixture, entering a value, undoing it, and
   checking the responsive layouts.
6. No game state is written to cookies or browser storage; reloading starts a
   fresh session.

This scope is a recommendation, not a blocker requiring more product
decisions. Use it as the initial implementation target unless the product
scope changes.

## Suggested implementation sequence

### Phase 0 — Establish the first slice

Use the proposed fixture-based slice and acceptance criteria above. The
remaining decisions about difficulty calibration and redo do not block this
work. Keep experiments behind strategy/configuration interfaces.

### Phase 1 — Domain model and rules

**Status: complete (first increment).**

- Define a compact, validated variant-aware puzzle representation and
  explicit result types.
- Implement row, column, rectangular-region, and candidate validation without
  UI concerns.
- Add focused tests for 6×6 (2×3), 9×9 (3×3), and 12×12 (3×4) puzzles,
  including valid grids, duplicate conflicts, malformed variants, and
  candidates. Include cases that catch accidental assumptions about 9 values
  or square regions.
- Implemented in `src/app/domain/sudoku.ts`; focused tests are in
  `src/app/domain/sudoku.spec.ts`.

### Phase 2 — Solver and uniqueness

**Status: baseline complete; modular solver family scaffold added.**

- Provide separate strategy interfaces and selection points for finding one
  solution and counting solutions.
- Implement baseline recursive backtracking with deterministic behavior for
  every supported variant.
- Add `find one` and `count up to two` operations; distinguish invalid,
  conflicting, unsolvable, unique, and multiple-solution cases.
- Add representative fixture puzzles and tests, including empty and
  contradictory boards.
- Define strategy selection/options so alternative algorithms can be added
  without changing callers. Generic `solveSudoku` and
  `countSudokuSolutions` functions accept independent strategies and default
  to the baseline backtracking implementations.
- Implemented in `src/app/domain/sudoku-solver.ts`. The baseline strategy
  searches row-major and tries values in ascending order; strategies are
  exposed through separate `sudokuSolvers` and `sudokuSolutionCounters`
  registries. Counting defaults to a limit of two and reports when the limit
  is reached.
- The modular family scaffold is in
  `src/app/domain/modular-backtracking-solver.ts`. It defines a replaceable
  cell-priority strategy and optional forced-move strategies. Its first
  `modularBacktrackingSolver` entry deliberately throws a clear
  not-implemented error until its search is implemented. A normal test calls
  this entry and is expected to fail until the implementation is completed;
  keep this failure visible rather than marking it as an expected pass.
- Tests cover each initial variant, multiple solutions, unique solutions,
  conflicting givens, a locally valid but unsolvable puzzle, malformed input,
  invalid limits, bounded counts, independent strategy dispatch, and the
  modular stub in `src/app/domain/sudoku-solver.spec.ts`.

### Phase 3 — Playable UI vertical slice

- Build a responsive board using bundled fixture puzzles for the initial
  variants. Meet the first-slice acceptance criteria above.
- Add cell selection, given-vs-player styling, answer entry, notes, an undo
  button, and keyboard/touch number input. Check keyboard answers on cell
  blur or after three seconds of inactivity, whichever comes first.
- Start the Playwright smoke tests here, including narrow mobile and desktop
  viewports.

### Phase 4 — Difficulty and benchmarks

- Add a baseline evaluator using transparent metrics (for example search
  depth/nodes) and a stable score/category contract.
- Create a small fixed benchmark corpus and report performance plus work
  counters.
- Add a later human-technique evaluator (singles, pairs, and progressively
  harder techniques) as a distinct strategy; do not equate brute-force cost
  with human solving difficulty without labeling that limitation.
- Define and validate the numeric difficulty normalization and map it to the
  seven user-facing labels. Test the mapping separately for each board size,
  including sizes where the top labels may not be attainable.
- Benchmark candidate-search strategies that seek the best difficulty match;
  include score distance, number of candidates evaluated, and time/work
  counters in reports.

### Phase 5 — Puzzle generation

- Generate complete valid grids for each supported variant, remove clues, and
  verify uniqueness with the selected solution-counting strategy.
- Evaluate each candidate with the selected difficulty strategy and accept
  only puzzles in the requested interval.
- Support a bounded search for the best-matching candidate and report what
  was searched, the best score found, and when the requested band was not
  reached.
- If no candidate falls inside the requested range, offer the nearest
  candidates below and above it (or the only available side), showing the
  requested numeric range and each candidate's score and difficulty label.
- Add deterministic seeded tests, attempt/time budgets, and explicit
  no-match outcomes.

### Phase 6 — Modes and hypothesis tree

- Add relaxed mode and three-heart mode with explicit, tested penalty rules.
- Implement branch nodes as immutable parent-plus-delta states; add switching,
  conflict status, and filtering to non-conflicting leaves.
- Test that moves, conflicts, and lost hearts in one branch do not leak into
  sibling branches.

### Phase 7 — Settings and input experiments

- Make input mechanism selectable.
- Start with an accessible keypad/toolbar and keyboard input.
- Prototype the radial selector behind a setting/feature option; evaluate
  discoverability, accuracy, touch ergonomics, and accessibility before making
  it a default.

### Phase 8 — Export/import and end-to-end coverage

- Define and validate a versioned export schema; implement explicit download
  and import with helpful error handling.
- Add Playwright flows for generating a puzzle, solving/using notes, each game
  mode, branch navigation, and export/import continuation.
- Run E2E checks at narrow mobile and desktop viewport sizes.

### Phase 9 — Release and refinement

- Run unit tests, E2E tests, production build, and benchmark reports.
- Check bundle size and responsiveness; profile before optimizing.
- Deploy the static build to GitHub Pages and verify the hosted app, assets,
  and base path.

## Confirmed decisions

- **Difficulty:** use a numeric scale internally and user-facing labels
  **Very easy, Easy, Medium, Hard, Very hard, Extreme, Ultimate**. Aim to
  normalize across variants, but allow some labels to be unattainable on
  smaller boards. The mapping and normalization still need calibration.
- **Uniqueness:** generated puzzles must have exactly one solution.
- **Mistakes:** compare against the unique solution. In normal play, every
  incorrect placement costs one heart, even if no direct Sudoku rule conflict
  is visible. Placing the same wrong value again is another incorrect
  placement and costs another heart.
- **Keyboard answer-check timing:** check on cell focus leaving or after three
  seconds without an edit, whichever occurs first; reset the timer on edits.
  This is the recommended initial timeout and can be adjusted based on
  usability testing.
- **Undo:** include an undo button. Undoing restores the board state but does
  not refund a heart already lost. Finalize any pending keyboard entry before
  applying undo.
- **Difficulty fallback:** if search finds no puzzle in the requested numeric
  range, offer the closest score below and above the range. If only one side
  has a match, offer that one. Show the selected numeric range and each
  candidate's numeric score and difficulty label.
- **Heart count:** three-heart mode uses one counter for the whole Sudoku.
- **Hypothesis branches:** a branch represents an assumption and its
  descendants. Branches started with an incorrect assumption are intended for
  exploration and do not run heart checks. Heart-check eligibility is derived
  from the parent node's eligibility and whether the current split choice
  matches the stored solution. On eligible paths, each incorrect committed
  placement costs from the one shared heart counter; ordinary mistakes do not
  disable subsequent checks. There are no separate branch health pools.
- **Direct conflicts:** duplicates within a row, column, or region are
  highlighted independently of heart checks, including on speculative
  branches.
- **Hypothesis conflict markers:** direct duplicates automatically mark a
  leaf; solver-detected no-completion states do not automatically mark or
  filter leaves. Players may manually mark a leaf as a conflict. Validate
  manual marks against the in-memory unique solution: record a false claim
  and apply the heart rule on an eligible path if the leaf still agrees with
  that solution.
- **Hidden solution:** keep the unique solution in runtime state for move and
  branch checks; never show or include it in exported game data. Recreate it
  when importing an export. Routine move checking and branch eligibility
  compare values to this solution and do not run solver searches.
- **Generation search:** make algorithm selection and candidate search
  available for experiments. When the selected range has no match, offer the
  nearest candidates below and above it (or the only available side), clearly
  showing their numeric scores and labels.
- **Export:** do not include the solution in the exported state; recompute it
  from the unique puzzle when importing.
- **Input default:** leave the default open for now; a keypad/toolbar with
  keyboard support is the current recommendation, and the input mechanism
  should remain replaceable through settings.
- **Variants:** use generic, size- and region-aware models and rules. The
  initial examples remain 6×6 (2×3), 9×9 (3×3), and 12×12 (3×4).
- **Larger values:** display and expose each value `1..N` as a distinct
  button. For keyboard entry, check when focus leaves the cell or after three
  seconds of inactivity, whichever occurs first, so multi-digit values such
  as `10` can be entered without a false penalty.
- **Code documentation:** use TSDoc/JSDoc-style `/** ... */` comments for
  every function and class, and for exported types or other declarations when
  their intent or invariants are not obvious. Write comments for IDE hover
  previews: give a concise summary and document parameters, return values,
  errors, and non-obvious behavior where useful. Avoid comments that merely
  restate obvious code; apply this convention consistently throughout the
  codebase.

## Open questions to clarify before implementing affected features

1. **Difficulty calibration:** The user-facing labels and numeric scale are
   decided, but their thresholds and cross-variant normalization are
   deliberately deferred until later experimentation and benchmarks. Avoid
   locking score boundaries prematurely.
2. **Redo:** Undo is required; whether to also provide redo can be decided
   during interaction design. Any redo must not refund or duplicate heart
   penalties.

These questions do not block implementing the generic Sudoku rules, baseline
solver, unique-solution counter, or initial undo behavior.

## Current repository and handoff notes

- Repository: `alexander-rass/sudoku`; Git remote `origin` points to
  `git@github.com:alexander-rass/sudoku.git`.
- Product name: **Sudoku: Ninth Horizon**. The Angular/npm identifier is
  `sudoku-ninth-horizon`; the GitHub Pages repository path remains `/sudoku/`.
- The project is an Angular application. Its UI is still the generated Angular
  starter. The variant-aware domain model and rule functions are implemented
  in `src/app/domain/sudoku.ts`. Independent solver and solution-counter
  strategies plus the modular solver scaffold are in
  `src/app/domain/sudoku-solver.ts` and
  `src/app/domain/modular-backtracking-solver.ts`. Puzzle generation,
  difficulty evaluation, game modes, and persistence/export are not
  implemented yet.
- `angular-cli-ghpages` is configured. `npm run deploy` builds and publishes
  to the `gh-pages` branch; the configured output is
  `dist/sudoku-ninth-horizon/browser` with base href `/sudoku/`.
- A deployment dry run was verified with `npm run deploy -- --dry-run`; it
  targeted the expected GitHub repository and `gh-pages` branch without
  publishing. GitHub Pages must still be configured to deploy from the
  `gh-pages` branch root.
- Useful commands: `npm start`, `npm test -- --watch=false`,
  `npm run build`, and `npm run deploy -- --dry-run`.
- Unit tests use the configured Angular/Vitest test setup. Playwright is a
  requested future E2E tool and has not yet been added.
- Keep this document current when requirements, decisions, or project
  architecture change. Put implementation detail and ongoing plans here;
  keep `README.md` as the short project and developer entry point.
