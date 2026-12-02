import { unified } from '@astrojs/markdown-remark';
import react from '@astrojs/react';
import starlight from '@astrojs/starlight';
import { parla } from '@parlajs/compiler/vite';
import { defineConfig } from 'astro/config';
import starlightBlog from 'starlight-blog';
import starlightLinksValidator from 'starlight-links-validator';

import { baseLinks } from './src/baseLinks.ts';

const base = '/parla';
const repo = 'https://github.com/parlajs/parla';

export default defineConfig({
  site: 'https://parlajs.github.io',
  base,
  markdown: { processor: unified({ rehypePlugins: [[baseLinks, { base }]] }) },
  integrations: [
    react(),
    starlight({
      title: 'Parla',
      description: 'Type-safe i18n: one API, per-locale lazy loading, ICU and MessageFormat 2.',
      logo: { src: './public/logo.svg', replacesTitle: true },
      favicon: '/icon.svg',
      social: [{ icon: 'github', label: 'GitHub', href: repo }],
      editLink: { baseUrl: `${repo}/edit/main/site/src/content/docs/` },
      // Code on the page's own background
      expressiveCode: {
        themes: ['github-dark-dimmed', 'github-light'],
        styleOverrides: {
          codeBackground: 'var(--sl-color-black)',
          borderColor: 'var(--sl-color-gray-6)',
          borderRadius: '0.5rem',
          frames: { shadowColor: 'transparent', editorTabBarBackground: 'var(--sl-color-gray-7)' },
        },
      },
      components: { PageTitle: './src/components/PageTitle.astro' },
      customCss: ['./src/styles/theme.css', './src/styles/site.css'],
      plugins: [
        starlightLinksValidator({ components: [['FeatureCard', 'href']] }),
        starlightBlog({
          authors: { marco: { name: 'Marco Pasqualetti', url: 'https://github.com/marcalexiei' } },
        }),
      ],
      // `slug` fails the build for a page that does not exist
      sidebar: [
        {
          label: 'Introduction',
          items: [
            { label: 'Why Parla', slug: 'why' },
            {
              label: 'Getting started',
              slug: 'getting-started',
            },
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
            {
              label: 'Reference',
              items: [
                { label: '@parlajs/core', slug: 'core/api' },
                {
                  label: 'CLI and Vite plugin',
                  slug: 'core/cli',
                },
                { label: 'parla.config.ts', slug: 'core/config' },
              ],
            },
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
            { label: 'React', slug: 'adapters/react', attrs: { 'data-framework': 'react' } },
            {
              label: 'React: components and routes',
              slug: 'adapters/react-components',
              attrs: { 'data-framework': 'react' },
            },
            {
              label: 'React: testing',
              slug: 'adapters/react-testing',
              attrs: { 'data-framework': 'react' },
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
      ],
    }),
  ],
  vite: { plugins: [parla()] },
});
