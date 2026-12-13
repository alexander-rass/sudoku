# Sudoku: Ninth Horizon

A browser-based Sudoku app focused on configurable puzzle generation, swappable
solver and difficulty algorithms, and flexible ways to play. The engine is
planned to support variable board sizes and rectangular regions, including
6×6 (2×3 regions), 9×9 (3×3), and 12×12 (3×4).

The app is intended to be static and client-side only: no accounts, cookies, or
automatic saving. An explicit export/import feature is planned for resuming a
game later.

## Development

- `npm start` starts the local development server.
- `npm test -- --watch=false` runs the unit tests once.
- `npm run build` creates the production build.
- `npm run deploy` publishes the build to the `gh-pages` branch. GitHub Pages
  must be configured to deploy from that branch's root folder.

See [ROADMAP.md](./ROADMAP.md) for requirements, design proposals, open
decisions, and the recommended implementation sequence.
