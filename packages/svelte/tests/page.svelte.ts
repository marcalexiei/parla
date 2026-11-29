interface Page {
  count: number;
  late: boolean;
  posts: (locale: string) => Promise<string>;
}

export const page: Page = $state({ count: 0, late: false, posts: async () => Promise.resolve('') });
