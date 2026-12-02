import type { MessageRuntime } from './runtime.ts';

const ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** For `createParla({ escape })` in HTML: the five characters i18next escapes too. */
export function escapeHtml(text: string): string {
  return text.replaceAll(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
}

// Every param becomes text through `str` or `f`; translations and markup output never do.
export const escaping = (rt: MessageRuntime, escape: (text: string) => string): MessageRuntime => ({
  ...rt,
  str: (value) => escape(rt.str(value)),
  f: (name, value, options) => escape(rt.f(name, value, options)),
  n: (value) => escape(rt.n(value)),
});
