import { createComponent, createMemo, Loading } from 'solid-js';
import type { Element } from 'solid-js';

import { ParlaProvider, useParla } from '../src/index.ts';
import type { Catalog, Namespace, NamespaceKind, Parla } from '../src/index.ts';

// No JSX: Node runs this file as it is, and the browser hydrates it.
interface NotesMessages<Node> {
  hi: (params: { b: (children: Node) => Node }) => Node;
}
interface NotesKind extends NamespaceKind {
  readonly messages: NotesMessages<this['node']>;
}

export const catalog: Catalog = { locales: ['en'], sourceLocale: 'en', format: 1 };

export const notes: Namespace<'notes', NotesKind> = {
  name: 'notes',
  load: {
    en: async () =>
      Promise.resolve({
        default: ($) => ({
          hi: (p: Record<string, unknown>) => $.rich(['A ', $.tag(p, 'b', ['bold']), ' note']),
        }),
      }),
  },
};

function Note(): Element {
  const { t } = useParla([notes]);
  return createMemo(() => t().notes.hi({ b: (children) => ['*', children, '*'] })) as never;
}

export const App = (parla: Parla): Element =>
  createComponent(ParlaProvider, {
    parla,
    get children() {
      return createComponent(Loading, {
        fallback: 'loading',
        get children() {
          return createComponent(Note, {});
        },
      });
    },
  });
