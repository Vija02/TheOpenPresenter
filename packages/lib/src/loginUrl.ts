/** The login page, coming back to the current page afterwards. */
export const getLoginUrl = (): string => {
  const { pathname, search, hash } = window.location;
  return `/login?next=${encodeURIComponent(pathname + search + hash)}`;
};
