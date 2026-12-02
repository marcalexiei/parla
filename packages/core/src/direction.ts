import { maximize } from './match.ts';

// The scripts in use today; `Intl.Locale` gives the one a tag omits.
const RTL_SCRIPT = /^(?:adlm|arab|aran|hebr|mand|nkoo|rohg|samr|syrc|thaa|yezi)$/i;
// Where nothing does: without `Intl.Locale` (Hermes), or a language its data lacks.
const RTL_LANGUAGE = /^(?:ar|ckb|dv|fa|he|iw|ks|nqo|ps|sd|syr|ug|ur|yi)$/;

/** For `<html dir>`. By script, as Firefox lacks `getTextInfo` and a server and client must agree. */
export function direction(locale: string): 'ltr' | 'rtl' {
  const { language = '', script } = maximize(locale) ?? {};
  return (script === undefined ? RTL_LANGUAGE.test(language) : RTL_SCRIPT.test(script))
    ? 'rtl'
    : 'ltr';
}
