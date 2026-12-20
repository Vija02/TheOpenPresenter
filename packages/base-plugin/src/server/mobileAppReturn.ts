// Same schemes /native-app/return accepts
const APP_RETURN_URL =
  /^(theopenpresenter-mobile|exp\+theopenpresenter-mobile):\/\/[\w\-./:?=&%]{0,256}$/;

export const parseAppReturnTo = (value: unknown): string | null =>
  typeof value === "string" && APP_RETURN_URL.test(value) ? value : null;

export const appReturnPageUrl = (returnTo: string | null | undefined) =>
  returnTo
    ? `${(process.env.ROOT_URL ?? "").replace(/\/$/, "")}/native-app/return?to=${encodeURIComponent(returnTo)}`
    : null;
