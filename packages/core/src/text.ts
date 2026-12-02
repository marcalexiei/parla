export function text(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'boolean' ||
    value instanceof Date
  ) {
    return value.toString();
  }
  return '';
}

export function toDate(value: unknown): Date {
  return value instanceof Date ? value : new Date(value as string | number);
}
