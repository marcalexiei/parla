---
'@parlajs/compiler': patch
---

feat: `Diagnostic` is a union of `ErrorDiagnostic` and `WarningDiagnostic`, so its `code` narrows its `level`
