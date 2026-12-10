# DevPalette

A VS Code extension that ships many color themes inspired by developer tools.
Users install it once and pick themes from the VS Code theme picker.

## How the project works

- `palettes/*.json` is the source of truth: about 30 colors per theme.
- `scripts/build.mjs` checks every palette and generates:
  - `themes/<slug>-color-theme.json` (full VS Code theme)
  - `contributes.themes` in `package.json`
  - the themes table in `README.md` (between the `themes:start` and `themes:end` markers)
- Never edit `themes/`, the `contributes.themes` list or the README table by
  hand. Change a palette, then run `npm run build`.

## Commands

- `npm run build`: check palettes and regenerate everything.
- `npm run check`: check palettes only.
- `npm run lint`: ESLint, must pass with zero warnings.
- `npm run package`: build and create a `.vsix`.

## Rules for palettes

- Code colors (except comments and punctuation) need 4.5:1 contrast with the
  editor background; comments and punctuation need 3:1. The build enforces this.
- A new theme must not look like an existing one. Treat the build's
  "look very similar" warning as a failure and change the palette.
- Theme names are original. Company names appear only in `inspiredBy`
  (README table), never in a theme name, file name or package name.
- No logos or brand assets anywhere in the extension.

## Rules for working in this repo

- Never commit, push or open pull requests. Leave all changes uncommitted.
- Never add "Generated with Claude Code" or similar lines anywhere.
- Linting must pass strictly before you call a task done.
- Write all docs (README, CHANGELOG) in the Google developer documentation
  style: https://developers.google.com/style
