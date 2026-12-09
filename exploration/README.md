# Design exploration (not part of the build)

Two visual directions for the Quick Challenge were compared: A (incident terminal) and B (SRE console).
B was chosen and is served at `/`. These files are kept for reference only.

- `routes/terminal` and `routes/console` were the pages at `/explore/terminal` and `/explore/console`.
  They live outside `app/`, so Next.js does not build or publish them.
- `explore.spec.ts` was the comparison spec. To run it again, copy the two route folders back to
  `app/explore/`, copy the spec into `e2e/`, then `npm run build && npx playwright test e2e/explore.spec.ts`.
- The `Quick` component still accepts `theme="terminal"` and the CSS for it remains in `app/globals.css`.
