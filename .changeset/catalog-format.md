---
'@parlajs/compiler': minor
'@parlajs/core': minor
'@parlajs/react': minor
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
---

feat!: `createParla` checks the format of `catalog.js`, and the runtime internals leave the public API

Run `parla build` after upgrading; a `Catalog` written by hand needs `format: 1`. `createRuntime`, `Loader`, `MessageFactory`, `MessageModule`, `MessageRuntime`, `RuntimeOptions` and `SelectorValue` are no longer exported.
