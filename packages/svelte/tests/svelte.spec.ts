import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createParla } from '../src/index.ts';
import type { Catalog, Parla } from '../src/index.ts';

import Held from './Held.svelte';
import Lazy from './Lazy.svelte';
import { page } from './page.svelte.ts';
import Parent from './Parent.svelte';
import Root from './Root.svelte';
import Shop from './Shop.svelte';
import { broken, shop } from './shop.ts';

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

const mounted: Array<Record<string, unknown>> = [];
const text = (selector: string): string | null | undefined =>
  document.querySelector(selector)?.textContent;

const shown = (): string => document.body.textContent.replaceAll(/\s+/g, ' ').trim();

function show(props: Record<string, unknown>): void {
  mounted.push(mount(Root, { target: document.body, props: { namespace: shop, ...props } }));
  flushSync();
}

describe('@parlajs/svelte', () => {
  afterEach(async () => {
    await Promise.all(mounted.splice(0).map(async (app) => unmount(app)));
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('warns when handed an instance another copy of core made', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    show({ parla: createParla({ catalog }), child: Shop });
    expect(warn).not.toHaveBeenCalled();
    show({ parla: { ...createParla({ catalog }) }, child: Shop });
    expect(warn.mock.calls).toStrictEqual([
      ['[parla] this instance comes from another copy of @parlajs/core: dedupe it'],
    ]);
  });

  it('waits until the namespace loads, renders rich text, then switches locale in place', async () => {
    const parla = createParla({ catalog });
    show({ parla, child: Shop });
    expect(text('u')).toBe('pending');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    expect(text('p')).toBe('Read <b>');
    expect(document.querySelector('a')?.getAttribute('href')).toBe('/terms');
    const heading = document.querySelector('h1');
    const seen = new Set<string | undefined>();
    const watcher = new MutationObserver(() => {
      seen.add(document.body.textContent.replaceAll(/\s/g, ''));
    });
    watcher.observe(document.body, { childList: true, characterData: true, subtree: true });
    document.querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    watcher.disconnect();
    expect([...seen]).toStrictEqual(['NegozioLeggi<b>it']);
    expect(document.querySelector('h1')).toBe(heading);
  });

  it('ends in the locale switched to while the namespace was loading', async () => {
    const parla = createParla({ catalog });
    show({ parla, child: Shop });
    await parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    expect(text('button')).toBe('it');
  });

  it('shows one locale while Svelte holds a switch back for data', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop]);
    const data = Promise.withResolvers<string>();
    page.posts = async (locale): Promise<string> =>
      locale === 'it' ? data.promise : Promise.resolve('posts');
    show({ parla, child: Held });
    await vi.waitFor(() => {
      expect(shown()).toBe('posts 0 Shop en');
    });
    await parla.switchLocale('it');
    flushSync();
    page.count = 1;
    await tick();
    page.late = true;
    await tick();
    expect(parla.locale).toBe('it');
    expect(shown()).toMatch(/^posts 1 Shop en(?: 1 Shop en)?$/);
    data.resolve('articoli');
    await vi.waitFor(() => {
      expect(shown()).toBe('articoli 1 Negozio it 1 Negozio it');
    });
  });

  it('useParlaLoaded renders without t until it loads, with no boundary pending', async () => {
    const parla = createParla({ catalog });
    show({ parla, child: Lazy });
    expect(text('i')).toBe('loading');
    expect(text('u')).toBeUndefined();
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    await parla.switchLocale('it');
    flushSync();
    expect(text('h1')).toBe('Negozio');
    expect(text('b')).toBe('en,it');
  });

  it('useParlaLoaded has t on the first render once loaded ahead', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop]);
    show({ parla, child: Lazy });
    expect(text('h1')).toBe('Shop');
  });

  it('useParlaLoaded hands a failed download to the boundary', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    show({ parla: createParla({ catalog }), child: Lazy, namespace: broken });
    await vi.waitFor(() => {
      expect(text('em')).toBe('offline');
    });
  });

  it('passes a `t` of several namespaces down', async () => {
    const parla = createParla({ catalog });
    show({ parla, child: Parent });
    await vi.waitFor(() => {
      expect(text('b')).toBe('Hello Shop');
    });
    await parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('b')).toBe('Ciao Negozio');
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
    show({ parla, child: Lazy });
    expect(left).not.toHaveBeenCalled();
    await Promise.all(mounted.splice(0).map(async (app) => unmount(app)));
    await vi.waitFor(() => {
      expect(left).toHaveBeenCalledTimes(1);
    });
  });

  it('explains a missing provider', () => {
    show({ child: Lazy });
    expect(text('em')).toMatch(/setParla/);
  });
});
