/** The page's link, from `at` or from the start */
export const momentLink = (href: string, at: number | null) => {
  const url = new URL(href);
  if (at === null) url.searchParams.delete("t");
  else url.searchParams.set("t", String(Math.round(at)));
  return url.toString();
};
