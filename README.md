<p align="center">
  <img src="./.github/assets/logo.svg" alt="Parla" width="320">
</p>

<p align="center">Type-safe i18n: one API, per-locale lazy loading, ICU and MessageFormat 2.</p>

<p align="center">
  <a href="https://parlajs.github.io/parla/"><strong>Documentation</strong></a> ·
  <a href="https://parlajs.github.io/parla-showcase/">Showcase</a> ·
  <a href="https://github.com/parlajs/parla-benchmark">Benchmarks</a>
</p>

_Parla_ (/ˈparla/, "PAR-lah") is Italian for "speaks", from the verb _parlare_, "to speak".

> **Status:** experimental (`0.0.0`), not on npm yet.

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

| Package                                  |                                         |
| ---------------------------------------- | --------------------------------------- |
| [`@parlajs/core`](packages/core)         | Runtime: locale state, loading, `Intl`  |
| [`@parlajs/compiler`](packages/compiler) | CLI and Vite plugin: catalogs → modules |

### Format adapters

| Package                                      |                                   |
| -------------------------------------------- | --------------------------------- |
| [`@parlajs/format-icu`](packages/format-icu) | ICU, for the compiler's `formats` |
| [`@parlajs/format-mf2`](packages/format-mf2) | MessageFormat 2, likewise         |

### Framework adapters

| Package                              |                                   |
| ------------------------------------ | --------------------------------- |
| [`@parlajs/react`](packages/react)   | React 19: `useParla`, `useLocale` |
| [`@parlajs/solid`](packages/solid)   | Solid 2, likewise                 |
| [`@parlajs/svelte`](packages/svelte) | Svelte 5, likewise                |
| [`@parlajs/vue`](packages/vue)       | Vue 3, likewise                   |

### Tooling

| Package                                        |                                 |
| ---------------------------------------------- | ------------------------------- |
| [`@parlajs/x18n-plugin`](packages/x18n-plugin) | [x18n](https://x18n.dev) plugin |

## Development

```sh
pnpm install && pnpm validate
```

Parla is built with the help of AI coding tools.

## License

[MIT](./LICENSE)
