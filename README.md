<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./.github/assets/logo-dark.svg">
    <img src="./.github/assets/logo.svg" alt="Parla" width="320">
  </picture>
</p>

<p align="center">Type-safe i18n: one API, per-locale lazy loading, ICU and MessageFormat 2.</p>

<p align="center">
  <a href="https://parlajs.github.io/parla/"><strong>Documentation</strong></a> ·
  <a href="https://parlajs.github.io/parla-showcase/">Showcase</a> ·
  <a href="https://github.com/parlajs/parla-benchmark">Benchmarks</a>
</p>

<div align="center">

[![CI][CIBadge]][CIURL]
[![npm version][npmCoreBadge]][npmCoreURL]
[![license][licenseBadge]][licenseURL]

</div>

_Parla_ (/ˈparla/, "PAR-lah") is Italian for "speaks", from the verb _parlare_, "to speak".

> **Status:** experimental (`0.x`): a minor release may break, and its changelog says what to
> change. Upgrade every `@parlajs/*` package together, then run `parla build` again.

- **Typed loading**: `t` has only the namespaces you loaded.
- **Params from the message**: plurals, selects per branch, rich text.
- **Lazy per locale**: one chunk per locale and namespace; `switchLocale` loads, then switches.
- **ICU and MF2**, formatted with `Intl`: no locale data to ship.

```tsx
import { checkout } from './parla/namespaces/checkout.js';

const { t } = useParla([checkout]);

t.checkout.title(); // "Checkout"
t.checkout.cart.items({ count: 3 }); // "3 items"; count: number, required
t.checkout.terms({ link: (c) => <a href="/terms">{c}</a> });
```

## Start

```sh
pnpm add -D @parlajs/compiler
pnpm parla init   # config, catalogs, .gitignore; prints what is left
```

## Packages

### Core

| Package                                  | Version                                    |                                         |
| ---------------------------------------- | ------------------------------------------ | --------------------------------------- |
| [`@parlajs/core`](packages/core)         | [![npm][npmCoreBadge]][npmCoreURL]         | Runtime: locale state, loading, `Intl`  |
| [`@parlajs/compiler`](packages/compiler) | [![npm][npmCompilerBadge]][npmCompilerURL] | CLI and Vite plugin: catalogs → modules |

### Format adapters

| Package                                      | Version                                      |                                   |
| -------------------------------------------- | -------------------------------------------- | --------------------------------- |
| [`@parlajs/format-icu`](packages/format-icu) | [![npm][npmFormatIcuBadge]][npmFormatIcuURL] | ICU, for the compiler's `formats` |
| [`@parlajs/format-mf2`](packages/format-mf2) | [![npm][npmFormatMf2Badge]][npmFormatMf2URL] | MessageFormat 2, likewise         |

### Framework adapters

| Package                              | Version                                |                                   |
| ------------------------------------ | -------------------------------------- | --------------------------------- |
| [`@parlajs/react`](packages/react)   | [![npm][npmReactBadge]][npmReactURL]   | React 19: `useParla`, `useLocale` |
| [`@parlajs/solid`](packages/solid)   | [![npm][npmSolidBadge]][npmSolidURL]   | Solid 2, likewise                 |
| [`@parlajs/svelte`](packages/svelte) | [![npm][npmSvelteBadge]][npmSvelteURL] | Svelte 5, likewise                |
| [`@parlajs/vue`](packages/vue)       | [![npm][npmVueBadge]][npmVueURL]       | Vue 3, likewise                   |

### Tooling

| Package                                        | Version                                        |                                 |
| ---------------------------------------------- | ---------------------------------------------- | ------------------------------- |
| [`@parlajs/x18n-plugin`](packages/x18n-plugin) | [![npm][npmX18nPluginBadge]][npmX18nPluginURL] | [x18n](https://x18n.dev) plugin |

## Development

```sh
pnpm install && pnpm validate
```

Parla is built with the help of AI coding tools.

## License

[MIT](./LICENSE)

[CIBadge]: https://img.shields.io/github/actions/workflow/status/parlajs/parla/ci.yml?branch=main&event=push&label=CI&labelColor=0a0a0a
[CIURL]: https://github.com/parlajs/parla/actions/workflows/ci.yml
[licenseBadge]: https://npmx.dev/api/registry/badge/license/@parlajs/core
[licenseURL]: ./LICENSE
[npmCoreBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/core
[npmCoreURL]: https://npmx.dev/package/@parlajs/core
[npmCompilerBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/compiler
[npmCompilerURL]: https://npmx.dev/package/@parlajs/compiler
[npmFormatIcuBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/format-icu
[npmFormatIcuURL]: https://npmx.dev/package/@parlajs/format-icu
[npmFormatMf2Badge]: https://npmx.dev/api/registry/badge/version/@parlajs/format-mf2
[npmFormatMf2URL]: https://npmx.dev/package/@parlajs/format-mf2
[npmReactBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/react
[npmReactURL]: https://npmx.dev/package/@parlajs/react
[npmSolidBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/solid
[npmSolidURL]: https://npmx.dev/package/@parlajs/solid
[npmSvelteBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/svelte
[npmSvelteURL]: https://npmx.dev/package/@parlajs/svelte
[npmVueBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/vue
[npmVueURL]: https://npmx.dev/package/@parlajs/vue
[npmX18nPluginBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/x18n-plugin
[npmX18nPluginURL]: https://npmx.dev/package/@parlajs/x18n-plugin
