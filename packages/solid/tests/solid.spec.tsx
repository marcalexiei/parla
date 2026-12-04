import { render } from '@solidjs/web';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Errored, flush, Loading, Show } from 'solid-js';
import type { Element } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createParla, ParlaProvider, useLocale, useParla } from '../src/index.ts';
import type { Catalog, Namespace, NamespaceKind, Parla, Translations } from '../src/index.ts';

type Loader = Namespace['load'][string];

// What `parla build` would generate for these namespaces.
interface ShopMessages<Node> {
  title: () => string;
  terms: (params: { name: string; link: (children: Node) => Node }) => Node;
}
interface ShopKind extends NamespaceKind {
  readonly messages: ShopMessages<this['node']>;
}
interface ExtraKind extends NamespaceKind {
  readonly messages: { hello: () => string };
}

async function nextTask(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 10);
  });
}

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

const shopIn =
  (title: string, read: string, terms: string): Loader =>
  async () => {
    await nextTask();
    return {
      default: ($) => ({
        title: () => title,
        terms: (p: Record<string, unknown>) =>
          $.rich([read, $.tag(p, 'link', [terms, $.str(p['name'])])]),
      }),
    };
  };
const shop: Namespace<'shop', ShopKind, 'en' | 'it'> = {
  name: 'shop',
  load: {
    en: shopIn('Shop', 'Read the ', 'terms'),
    it: shopIn('Negozio', 'Leggi i ', 'termini'),
  },
};

const helloIn =
  (hello: string): Loader =>
  async () => {
    await nextTask();
    return { default: () => ({ hello: () => hello }) };
  };
const extra: Namespace<'extra', ExtraKind, 'en' | 'it'> = {
  name: 'extra',
  load: { en: helloIn('Hello'), it: helloIn('Ciao') },
};

const offline: Loader = async () => {
  await nextTask();
  throw new Error('offline');
};
// Built for English only, in an app that also speaks Italian.
const english = { name: 'english', load: { en: offline } } as Namespace<'english', ExtraKind>;

const bodies = vi.fn<() => void>();

function Shop(): JSX.Element {
  bodies();
  const { t } = useParla([shop]);
  const { locale, locales, switchLocale } = useLocale();
  return (
    <div>
      <h1>{t().shop.title()}</h1>
      <p>{t().shop.terms({ name: '<b>', link: (children) => <a href="/terms">{children}</a> })}</p>
      <button
        type="button"
        onClick={() => {
          void switchLocale(locales().find((l) => l !== locale()) ?? locale());
        }}>
        {locale()}
      </button>
    </div>
  );
}

// A child demands the namespaces it reads; a parent's wider `t()` satisfies it.
function Hello(props: { readonly t: Translations<typeof extra> }): JSX.Element {
  return <span>{props.t.extra.hello()}</span>;
}

function Greeting(): JSX.Element {
  const { t } = useParla([shop, extra]);
  return (
    <h1>
      <Hello t={t()} /> {t().shop.title()}
    </h1>
  );
}

function English(): JSX.Element {
  const { t } = useParla([english]);
  return <span>{t().english.hello()}</span>;
}

const roots: Array<() => void> = [];
const root = (): HTMLElement => document.body;
const text = (selector: string): string | null | undefined =>
  root().querySelector(selector)?.textContent;

function mount(parla: Parla, children: () => Element): () => void {
  const dispose = render(
    () => (
      <ParlaProvider parla={parla}>
        <Errored fallback={(error) => <em>{(error() as Error).message}</em>}>
          <Loading fallback={<i>loading</i>}>{children()}</Loading>
        </Errored>
      </ParlaProvider>
    ),
    root(),
  );
  roots.push(dispose);
  flush();
  return dispose;
}

describe('@parlajs/solid', () => {
  afterEach(() => {
    for (const dispose of roots.splice(0)) {
      dispose();
    }
    root().replaceChildren();
    bodies.mockReset();
    vi.restoreAllMocks();
  });

  it('warns when handed an instance another copy of core made', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    mount(createParla({ catalog }), () => <i />);
    expect(warn).not.toHaveBeenCalled();
    mount({ ...createParla({ catalog }) }, () => <i />);
    expect(warn.mock.calls).toStrictEqual([
      ['[parla] this instance comes from another copy of @parlajs/core: dedupe it'],
    ]);
  });

  it('waits until the namespace loads, renders rich text, then switches locale in place', async () => {
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    const parla = createParla({ catalog });
    mount(parla, () => <Shop />);
    expect(text('i')).toBe('loading');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    expect(text('i')).toBeUndefined();
    expect(text('p')).toBe('Read the terms<b>');
    expect(root().querySelector('a')?.getAttribute('href')).toBe('/terms');

    const heading = root().querySelector('h1');
    const seen = new Set<string | null>();
    const watch = new MutationObserver(() => {
      seen.add(root().textContent);
    });
    watch.observe(root(), { childList: true, characterData: true, subtree: true });
    root().querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    watch.disconnect();
    expect(text('p')).toBe('Leggi i termini<b>');
    expect(text('button')).toBe('it');
    // The whole tree switched at once, without the fallback.
    expect([...seen]).toStrictEqual(['NegozioLeggi i termini<b>it']);
    // Fine-grained: the component ran once and its element stayed.
    expect(root().querySelector('h1')).toBe(heading);
    expect(bodies).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('never waits for namespaces loaded ahead, and passes `t()` down typed', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop, extra]);
    mount(parla, () => <Greeting />);
    expect(text('h1')).toBe('Hello Shop');
    await parla.switchLocale('it');
    flush();
    expect(text('h1')).toBe('Ciao Negozio');
  });

  it('keeps the identity of `t()` across components', async () => {
    const parla = createParla({ catalog });
    const loaded = await parla.load([shop, extra]);
    const seen: Array<unknown> = [];
    function Probe(): JSX.Element {
      const { t } = useParla([extra, shop]);
      return <b>{(seen.push(t()), '')}</b>;
    }
    mount(parla, () => <Probe />);
    expect(seen).toStrictEqual([loaded]);
    expect(seen[0]).toBe(loaded);
  });

  it('shows one locale while Solid holds a switch back for data', async () => {
    const parla = createParla({ catalog });
    await parla.load([extra]);
    const data = Promise.withResolvers<string>();
    const [count, setCount] = createSignal(0);
    const [shown, setShown] = createSignal(false);
    function Posts(): JSX.Element {
      const { locale } = useLocale();
      const posts = createMemo(async () => (locale() === 'it' ? data.promise : 'posts'));
      return <i>{posts()}</i>;
    }
    function Probe(): JSX.Element {
      const { t } = useParla([extra]);
      const { locale } = useLocale();
      return <b>{`${count()} ${t().extra.hello()} ${locale()}`}</b>;
    }
    mount(parla, () => [
      <Loading>
        <Posts />
      </Loading>,
      <Probe />,
      <Show when={shown()}>
        <Probe />
      </Show>,
    ]);
    await vi.waitFor(() => {
      expect(root().textContent).toBe('posts0 Hello en');
    });
    await parla.switchLocale('it');
    flush();
    setCount(1);
    await nextTask();
    setShown(true);
    await nextTask();
    expect(parla.locale).toBe('it');
    expect(root().textContent).toMatch(/^posts1 Hello en(?:1 Hello en)?$/);
    data.resolve('articoli');
    await vi.waitFor(() => {
      expect(root().textContent).toBe('articoli1 Ciao it1 Ciao it');
    });
  });

  it('hands a failed download to <Errored>, and loads again on reset a second later', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    let online = false;
    const en: Loader = async () => (online ? extra.load.en() : offline());
    const flaky: typeof extra = { name: 'extra', load: { en, it: en } };
    const parla = createParla({ catalog });
    function Flaky(): JSX.Element {
      const { t } = useParla([flaky]);
      return <span>{t().extra.hello()}</span>;
    }
    roots.push(
      render(
        () => (
          <ParlaProvider parla={parla}>
            <Errored
              fallback={(error, reset) => (
                <button type="button" onClick={reset}>
                  {(error() as Error).message}
                </button>
              )}>
              <Loading fallback={<i>loading</i>}>
                <Flaky />
              </Loading>
            </Errored>
          </ParlaProvider>
        ),
        root(),
      ),
    );
    await vi.waitFor(() => {
      expect(text('button')).toBe('offline');
    });
    online = true;
    await new Promise((resolve) => {
      setTimeout(resolve, 1100);
    });
    root().querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(text('span')).toBe('Hello');
    });
  });

  it('hands a namespace built for other locales to <Errored>', () => {
    vi.spyOn(console, 'error').mockReturnValue();
    mount(createParla({ catalog }), () => <English />);
    expect(text('em')).toMatch(/namespace "english" was built for en, not it/);
  });

  it('follows another instance, and unsubscribes from the one it leaves', async () => {
    const [first, second] = [createParla({ catalog }), createParla({ catalog, locale: 'it' })];
    await first.load([extra]);
    await second.load([extra]);
    const left = vi.fn<() => void>();
    const parla: Parla = {
      ...first,
      subscribe: (listener) => {
        const unsubscribe = first.subscribe(listener);
        return () => {
          left();
          unsubscribe();
        };
      },
    };
    const [instance, setInstance] = createSignal(parla);
    const [shown, setShown] = createSignal(true);
    function Probe(): JSX.Element {
      const { t } = useParla([extra]);
      return <b>{t().extra.hello()}</b>;
    }
    roots.push(
      render(
        () => (
          <Show when={shown()}>
            <ParlaProvider parla={instance()}>
              <Probe />
            </ParlaProvider>
          </Show>
        ),
        root(),
      ),
    );
    flush();
    expect(text('b')).toBe('Hello');
    expect(left).not.toHaveBeenCalled();
    setInstance(second);
    flush();
    expect(text('b')).toBe('Ciao');
    expect(left).toHaveBeenCalledTimes(1);
    setInstance(parla);
    flush();
    expect(text('b')).toBe('Hello');
    setShown(false);
    flush();
    expect(left).toHaveBeenCalledTimes(2);
  });

  it('explains a missing provider', () => {
    vi.spyOn(console, 'error').mockReturnValue();
    roots.push(
      render(
        () => (
          <Errored fallback={(error) => <em>{(error() as Error).message}</em>}>
            <Shop />
          </Errored>
        ),
        root(),
      ),
    );
    flush();
    expect(text('em')).toMatch(/ParlaProvider/);
  });
});
