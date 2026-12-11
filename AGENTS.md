# omp-session-messages

**Tags** · `#area:docs`

This repository's rules decide its design, files, commands, tests and history. No rule from any other repository applies to it unless this file adopts it.

## Purpose

One omp extension: it lists the prompts the user typed in the current chat in a scrollable overlay, and each prompt can be copied to the system clipboard or pasted back into the composer.

## Layout

- `src/` — the extension modules.
- `test/` — Bun tests (`*.test.ts`).

## Dependencies

- No runtime dependencies, ever. The extension runs on omp's runtime and the Node standard library.
- Development dependencies are type-only and pinned exactly, with no version ranges.
- Nothing is vendored or copied from another project.

## Commands

- `bun install` — install the pinned development dependencies.
- `bun test` — run the test suite.
- `bunx tsc --noEmit` — typecheck `src/` and `test/`.

## Tests

- Tests use `bun:test`.
- Test pure functions and fake host doubles only: never a real omp session, never anything under `~/.omp`.

## Licence

MIT — see [LICENSE](LICENSE).

## History

- The branch is `main`.
- Commits follow Conventional Commits.
