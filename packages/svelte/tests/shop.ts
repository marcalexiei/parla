import type { Namespace, NamespaceKind } from '../src/index.ts';

type Loader = Namespace['load'][string];

interface ShopMessages<Node> {
  title: () => string;
  terms: (params: { name: string; link: (children: Node) => Node }) => Node;
}
interface ShopKind extends NamespaceKind {
  readonly messages: ShopMessages<this['node']>;
}

async function wait(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

const shopIn =
  (title: string, read: string): Loader =>
  async () => {
    await wait(10);
    return {
      default: ($) => ({
        title: () => title,
        terms: (p: Record<string, unknown>) => $.rich([read, $.tag(p, 'link', [$.str(p['name'])])]),
      }),
    };
  };
export const shop: Namespace<'shop', ShopKind, 'en' | 'it'> = {
  name: 'shop',
  load: { en: shopIn('Shop', 'Read '), it: shopIn('Negozio', 'Leggi ') },
};

interface ExtraKind extends NamespaceKind {
  readonly messages: { readonly hello: () => string };
}
const extraIn =
  (hello: string): Loader =>
  async () => {
    await wait(10);
    return { default: () => ({ hello: () => hello }) };
  };
export const extra: Namespace<'extra', ExtraKind, 'en' | 'it'> = {
  name: 'extra',
  load: { en: extraIn('Hello'), it: extraIn('Ciao') },
};

const offline: Loader = async () => {
  await wait(10);
  throw new Error('offline');
};
export const broken: typeof shop = { name: 'shop', load: { en: offline, it: offline } };
