# I18n Contributing Guide

This guide describes how to add or maintain a locale in the Nuwax frontend without breaking the runtime fallback chain.

## Supported Locales

- `zh-CN`: Simplified Chinese
- `zh-TW`: Traditional Chinese
- `zh-HK`: Hong Kong Traditional Chinese
- `en-US`: English
- `ja-JP`: Japanese

## Add A Locale

1. Add the Umi locale file under `src/locales/<locale>.ts`.
2. Add the runtime dictionary under `src/locales/i18n/<locale>.ts`.
3. Register the dictionary, locale matching and import defaults in `src/locales/i18n/index.ts`.
4. Register third-party locale adapters in `src/utils/i18nAdapters.ts`.
5. Update local fallback mappings in `src/constants/i18n.constants.ts` and `src/services/i18nRuntime.ts`.
6. Run the i18n checks and confirm there are no missing keys.

## Verification

Run `npm run i18n:check` for added lines in staged and unstaged changes. For a module breakdown of hardcoded text, legacy keys and invalid dictionary keys, run `npm run i18n:report`. The generated report stays local in `.cache/i18n/inventory.md`.

Both scans check translation keys in colocated `*.test.*` and `*.spec.*` files, but ignore Chinese test titles and fixture text. Check that each locale has the new keys and verify the affected screens. Follow the [testing strategy](../testing-strategy.md) for changes to the runtime or fallback logic.

When adding translated copy, keep product terms consistent: Agent, Workflow, Plugin, Skill, Knowledge Base, and Data Table should use the same translation across all screens.
