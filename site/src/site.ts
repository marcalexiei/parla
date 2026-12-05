// Imports no Starlight: Node reads this file too, and its types fail lib check outside the site.
export const site = 'https://parlajs.github.io';
export const base = '/parla';
export const description =
  'Type-safe i18n: one API, per-locale lazy loading, ICU and MessageFormat 2.';
export const repo = 'https://github.com/parlajs/parla';

// `slug` fails the build for a page that does not exist
export const sidebar = [
  {
    label: 'Introduction',
    items: [
      { label: 'Why Parla', slug: 'why' },
      {
        label: 'Getting started',
        slug: 'getting-started',
      },
      { label: 'Migrating', slug: 'migrating' },
      { label: 'AI agents', slug: 'agents' },
    ],
  },
  {
    label: 'Core',
    items: [
      { label: 'Namespaces', slug: 'core/namespaces' },
      { label: 'Loading', slug: 'core/loading' },
      {
        label: 'Switching locale',
        slug: 'core/switching-locale',
      },
      {
        label: 'Plurals and selects',
        slug: 'core/plurals-and-selects',
      },
      { label: 'Formatting', slug: 'core/formatting' },
      { label: 'Rich text', slug: 'core/rich-text' },
      { label: 'Fallbacks', slug: 'core/fallbacks' },
      { label: 'Monorepos', slug: 'core/monorepos' },
      {
        label: 'Runtimes and React Native',
        slug: 'core/runtimes',
      },
      { label: 'Server', slug: 'core/server' },
    ],
  },
  {
    label: 'Format adapters',
    items: [
      { label: 'ICU', slug: 'formats/icu' },
      { label: 'MessageFormat 2', slug: 'formats/mf2' },
      {
        label: 'Writing a format adapter',
        slug: 'formats/writing-an-adapter',
      },
    ],
  },
  {
    label: 'Framework adapters',
    items: [
      {
        label: 'React',
        items: [
          { label: 'Overview', slug: 'adapters/react' },
          { label: 'Testing', slug: 'adapters/react-testing' },
          { label: 'Next.js', slug: 'adapters/nextjs' },
        ],
      },
      { label: 'Solid', slug: 'adapters/solid', attrs: { 'data-framework': 'solid' } },
      { label: 'Svelte', slug: 'adapters/svelte', attrs: { 'data-framework': 'svelte' } },
      { label: 'Vue', slug: 'adapters/vue', attrs: { 'data-framework': 'vue' } },
      {
        label: 'Writing an adapter',
        slug: 'adapters/writing-an-adapter',
      },
    ],
  },
  {
    label: 'Tooling',
    items: [
      { label: '@parlajs/x18n-plugin', slug: 'tooling/x18n' },
      { label: 'knip', slug: 'tooling/knip' },
    ],
  },
  {
    label: 'Reference',
    items: [
      { label: '@parlajs/core', slug: 'core/api' },
      { label: 'CLI and Vite plugin', slug: 'core/cli' },
      { label: 'parla.config.ts', slug: 'core/config' },
    ],
  },
  {
    label: 'Links',
    items: [
      { label: 'GitHub', link: repo },
      { label: 'Showcase', link: 'https://parlajs.github.io/parla-showcase/' },
      {
        label: 'Benchmarks',
        link: 'https://github.com/parlajs/parla-benchmark',
      },
    ],
  },
];
