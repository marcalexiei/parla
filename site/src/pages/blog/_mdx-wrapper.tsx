import type { ReactNode } from 'react';
import { Layout } from 'vocs';

import { Byline } from '../../blog/Byline.tsx';

export default function BlogLayout({ children }: { children: ReactNode }): ReactNode {
  return (
    <Layout>
      <Byline />
      {children}
    </Layout>
  );
}
