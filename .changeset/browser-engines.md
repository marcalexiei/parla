---
'@parlajs/core': patch
'@parlajs/format-icu': patch
'@parlajs/format-mf2': patch
'@parlajs/react': patch
'@parlajs/solid': patch
'@parlajs/svelte': patch
'@parlajs/vue': patch
---

fix: the packages that run in browsers no longer state a Node range, which a strict-engines install on an older Node refused
