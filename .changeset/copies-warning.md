---
'@parlajs/core': patch
'@parlajs/react': patch
'@parlajs/solid': patch
'@parlajs/svelte': patch
'@parlajs/vue': patch
---

fix: an adapter warns when handed an instance another copy of `@parlajs/core` made, instead of core warning whenever two copies load, as in every Next.js app
