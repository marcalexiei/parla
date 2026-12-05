---
'@parlajs/compiler': patch
---

fix: MF2 markup with options fails the build, as a renderer takes only its children

Pass each option's value as a param instead.
