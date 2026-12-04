import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive, Suspense } from 'vue';
import type { App, Component, PropType, VNode } from 'vue';
import { renderToString } from 'vue/server-renderer';

import { createParla, ParlaProvider, useLocale, useParla, useParlaLoaded } from '../src/index.ts';
import type { Catalog, Namespace, NamespaceKind, Parla, Translations } from '../src/index.ts';

type Loader = Namespace['load'][string];

interface ShopMessages<Node> {
  title: () => string;
  terms: (params: { name: string; link: (children: Node) => Node }) => Node;
}
interface ShopKind extends NamespaceKind {
  readonly messages: ShopMessages<this['node']>;
}

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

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
const shop: Namespace<'shop', ShopKind, 'en' | 'it'> = {
  name: 'shop',
  load: { en: shopIn('Shop', 'Read '), it: shopIn('Negozio', 'Leggi ') },
};
const offline: Loader = async () => {
  await wait(10);
  throw new Error('offline');
};
const broken: typeof shop = { name: 'shop', load: { en: offline, it: offline } };

// A template, as an SFC's: `t` unwraps, rich text renders through `<component :is>`.
const Shop = defineComponent({
  async setup() {
    // Only `<script setup>` restores the instance after an await.
    const { locale, locales, switchLocale } = useLocale();
    const { t } = await useParla([shop]);
    const terms = (): unknown =>
      t.value.shop.terms({ name: '<b>', link: (c) => h('a', { href: '/terms' }, [c]) });
    return { t, terms, locale, locales, switchLocale };
  },
  template: `<h1>{{ t.shop.title() }}</h1><p><component :is="terms" /></p>
    <button @click="switchLocale(locales.find((l) => l !== locale))">{{ locale }}</button>`,
});

const Lazy = defineComponent({
  setup: () => useParlaLoaded([shop]),
  template: `<h1 v-if="t">{{ t.shop.title() }}</h1><i v-else>loading</i>`,
});

const Title = defineComponent({
  props: { t: { type: Object as PropType<Translations<typeof shop>>, required: true } },
  setup: (props) => (): VNode => h('b', props.t.shop.title()),
});
const Parent = defineComponent({
  async setup() {
    const { t } = await useParla([shop]);
    return (): VNode => h(Title, { t: t.value });
  },
});

const apps: Array<App> = [];
const text = (selector: string): string | null | undefined =>
  document.querySelector(selector)?.textContent;

function appOf(parla: Parla, child: Component): App {
  const app = createApp(() =>
    h(ParlaProvider, { parla }, () =>
      h(Suspense, null, { default: () => h(child), fallback: () => h('u', 'suspended') }),
    ),
  );
  apps.push(app);
  return app;
}

describe('@parlajs/vue', () => {
  afterEach(() => {
    for (const app of apps.splice(0)) {
      app.unmount();
    }
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('warns when handed an instance another copy of core made', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const Empty = defineComponent({ setup: () => (): null => null });
    appOf(createParla({ catalog }), Empty).mount(document.createElement('div'));
    // As `data()` or `reactive({ parla })` hands it on.
    appOf(reactive(createParla({ catalog })), Empty).mount(document.createElement('div'));
    expect(warn).not.toHaveBeenCalled();
    appOf({ ...createParla({ catalog }) }, Empty).mount(document.createElement('div'));
    expect(warn.mock.calls).toStrictEqual([
      ['[parla] this instance comes from another copy of @parlajs/core: dedupe it'],
    ]);
  });

  it('suspends until the namespace loads, renders rich text, then switches locale in place', async () => {
    const parla = createParla({ catalog });
    appOf(parla, Shop).mount(document.body);
    expect(text('u')).toBe('suspended');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    expect(text('p')).toBe('Read <b>');
    expect(document.querySelector('a')?.getAttribute('href')).toBe('/terms');
    const heading = document.querySelector('h1');
    const seen: Array<string | null> = [];
    const watcher = new MutationObserver(() => {
      seen.push(document.body.textContent);
    });
    watcher.observe(document.body, { childList: true, characterData: true, subtree: true });
    document.querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    watcher.disconnect();
    expect(new Set(seen.map((s) => s?.replaceAll(/\s/g, '')))).toStrictEqual(
      new Set(['NegozioLeggi<b>it']),
    );
    expect(document.querySelector('h1')).toBe(heading);
  });

  it('ends in the locale switched to while the namespace was loading', async () => {
    const parla = createParla({ catalog });
    appOf(parla, Shop).mount(document.body);
    await parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    expect(text('button')).toBe('it');
  });

  it('useParlaLoaded renders without t until it loads, with no Suspense', async () => {
    const parla = createParla({ catalog });
    appOf(parla, Lazy).mount(document.body);
    expect(text('i')).toBe('loading');
    expect(text('u')).toBeUndefined();
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    await parla.switchLocale('it');
    await nextTick();
    expect(text('h1')).toBe('Negozio');
  });

  it('useParlaLoaded has t on the first render once loaded ahead', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop]);
    appOf(parla, Lazy).mount(document.body);
    expect(text('h1')).toBe('Shop');
  });

  it('passes `t` down typed', async () => {
    const parla = createParla({ catalog });
    appOf(parla, Parent).mount(document.body);
    await vi.waitFor(() => {
      expect(text('b')).toBe('Shop');
    });
    await parla.switchLocale('it');
    await nextTick();
    expect(text('b')).toBe('Negozio');
  });

  it.each([
    ['useParla', async (): Promise<object> => useParla([broken])],
    ['useParlaLoaded', (): object => useParlaLoaded([broken])],
  ])('%s hands a failed download to the error handler', async (_, setup) => {
    const app = appOf(createParla({ catalog }), defineComponent({ setup, template: '<s />' }));
    const errors: Array<unknown> = [];
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.body);
    await vi.waitFor(() => {
      expect(errors).toStrictEqual([new Error('offline')]);
    });
  });

  it('useParlaLoaded loads again at a switch, after a failed download', async () => {
    const parla = createParla({ catalog });
    const half: typeof shop = { name: 'shop', load: { en: offline, it: shop.load.it } };
    const Half = defineComponent({
      setup: () => useParlaLoaded([half]),
      template: '<h1 v-if="t">{{ t.shop.title() }}</h1><i v-else>loading</i>',
    });
    const app = appOf(parla, Half);
    const errors: Array<unknown> = [];
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.body);
    await vi.waitFor(() => {
      expect(errors).toHaveLength(1);
    });
    expect(text('i')).toBe('loading');
    await parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
  });

  it('unsubscribes when unmounted', async () => {
    const core = createParla({ catalog });
    await core.load([shop]);
    const left = vi.fn<() => void>();
    const parla: Parla = {
      ...core,
      subscribe: (listener) => {
        const unsubscribe = core.subscribe(listener);
        return () => {
          left();
          unsubscribe();
        };
      },
    };
    const app = appOf(parla, Lazy);
    app.mount(document.body);
    expect(left).not.toHaveBeenCalled();
    app.unmount();
    apps.length = 0;
    expect(left).toHaveBeenCalledTimes(1);
  });

  it('renders on a server without loading ahead', async () => {
    const html = await renderToString(appOf(createParla({ catalog, locale: 'it' }), Shop));
    apps.length = 0;
    expect(html).toContain('<h1>Negozio</h1>');
    expect(html).toContain('<a href="/terms">&lt;b&gt;</a>');
  });

  it('leaves no listener after rendering on a server', async () => {
    const core = createParla({ catalog });
    const listeners = new Set<() => void>();
    const parla: Parla = {
      ...core,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    };
    for (let i = 0; i < 3; i += 1) {
      // oxlint-disable-next-line no-await-in-loop -- one request after another
      await renderToString(appOf(parla, Shop));
    }
    apps.length = 0;
    expect(listeners.size).toBe(0);
  });

  it('shows a locale switched to while a Suspense around the provider waits', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop]);
    const data = Promise.withResolvers<string>();
    const Slow = defineComponent({
      async setup() {
        const value = await data.promise;
        return (): VNode => h('s', value);
      },
    });
    const app = createApp(() =>
      h(Suspense, null, {
        default: () => h(ParlaProvider, { parla }, () => [h(Lazy), h(Slow)]),
      }),
    );
    apps.push(app);
    app.mount(document.body);
    await parla.switchLocale('it');
    data.resolve('late');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
  });

  it('explains a missing provider', () => {
    vi.spyOn(console, 'warn').mockReturnValue();
    expect(() => {
      createApp(Lazy).mount(document.createElement('div'));
    }).toThrow(/ParlaProvider/);
  });
});
