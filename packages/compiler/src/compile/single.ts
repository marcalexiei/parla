export interface Selector {
  numeric: boolean;
  raw: string;
  options: string;
}

function switchOn(value: string, cases: ReadonlyMap<string, string>): string {
  const body = [...cases].map(([key, code]) => `case ${key}: return ${code};`);
  return body.length > 0 ? `switch (${value}) { ${body.join(' ')} } ` : '';
}

/** One selector needs no `pick`: exact numbers first, then the category or text, then the catch-all. */
export function single(
  { numeric, raw, options }: Selector,
  variants: ReadonlyArray<{ key: string | null; code: string }>,
): string {
  const exact = new Map<string, string>();
  const named = new Map<string, string>();
  let rest: string | undefined;
  for (const { key, code } of variants) {
    if (key === null) {
      rest ??= code;
      continue;
    }
    // A letter starts a category, never a number.
    const isExact = numeric && (key.codePointAt(0) ?? 65) < 65;
    const cases = isExact ? exact : named;
    const literal = isExact ? String(Number(key)) : JSON.stringify(key);
    cases.set(literal, cases.get(literal) ?? code);
  }
  // Both formats require a catch-all; without one, `pick` takes the last variant too.
  rest ??= variants.at(-1)?.code ?? '""';
  const number = `Number(${raw})`;
  const value = numeric ? `$.c(${raw}${options})` : `$.s(${raw})`;
  if (exact.size > 1 || named.size > 1) {
    return `{ ${switchOn(number, exact)}${switchOn(value, named)}return ${rest}; }`;
  }
  let code = rest;
  for (const [key, matched] of named) {
    code = `${value} === ${key} ? ${matched} : ${code}`;
  }
  for (const [key, matched] of exact) {
    code = `${number} === ${key} ? ${matched} : ${code}`;
  }
  return code;
}
