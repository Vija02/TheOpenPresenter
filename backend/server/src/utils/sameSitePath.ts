/**
 * `value` if it's a path on this site, otherwise undefined. Rejects `//host`
 * and `/\host`: browsers treat both as another site.
 */
export const sameSitePath = (value: string | undefined | null) =>
  value && value.startsWith("/") && !/^\/[/\\]/.test(value) ? value : undefined;
