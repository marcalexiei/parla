import { unified } from '@astrojs/markdown-remark';
import react from '@astrojs/react';
import starlight from '@astrojs/starlight';
import type { StarlightPlugin } from '@astrojs/starlight/types';
import { parla } from '@parlajs/compiler/vite';
import { defineConfig } from 'astro/config';
import starlightBlog from 'starlight-blog';
import starlightLinksValidator from 'starlight-links-validator';

import { baseLinks } from './src/baseLinks.ts';
import { base, description, repo, sidebar, site } from './src/site.ts';

// Set after starlight-blog, which warns on overrides it finds; these wrap its own
const blogOverrides: StarlightPlugin = {
  name: 'blog-overrides',
  hooks: {
    'config:setup': ({ config, updateConfig }) => {
      updateConfig({
        components: {
          ...config.components,
          MarkdownContent: './src/components/MarkdownContent.astro',
          ThemeSelect: './src/components/ThemeSelect.astro',
        },
      });
    },
  },
};

export default defineConfig({
  site,
  base,
  markdown: { processor: unified({ rehypePlugins: [[baseLinks, { base }]] }) },
  integrations: [
    react(),
    starlight({
      title: 'Parla',
      description,
      logo: { light: './public/logo.svg', dark: './public/logo-dark.svg', replacesTitle: true },
      favicon: '/icon.svg',
      // `docs/404.md` renders it, through the docs route
      disable404Route: true,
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
        blogOverrides,
      ],
      sidebar,
    }),
  ],
  vite: { plugins: [parla()] },
});
