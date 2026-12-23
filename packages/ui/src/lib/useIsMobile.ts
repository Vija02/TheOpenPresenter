import { useMediaQuery } from "./useMediaQuery";

/** Narrower than Tailwind's `md` (`--breakpoint-desktop`) is a phone */
const MOBILE_QUERY = "not all and (min-width: 48rem)";

/** The one check for phone-sized screens, shared by every app and package */
export const useIsMobile = (): boolean => useMediaQuery(MOBILE_QUERY);
