const userAgent = () =>
  typeof navigator === "undefined" ? "" : navigator.userAgent;

const chromeVersion = () => {
  const match = /Chrome\/(\d+)/.exec(userAgent());
  return match ? Number(match[1]) : null;
};

export const isCastReceiver = () => userAgent().includes("CrKey");

export const isMobileApp = () => userAgent().includes("TheOpenPresenterMobile");

/**
 * Whether video can be faded with opacity. Underpowered devices draw video on a
 * hardware layer that can't be faded. So fading it there flickers or jumps.
 */
export const canFadeVideo = () => !isCastReceiver();

/**
 * Whether an outline can sit under the text with `paint-order`, which HTML
 * text gets from Chrome 123. Before that it's drawn over the letters.
 */
export const canOutlineUnderText = () => {
  const version = chromeVersion();
  return version === null || version >= 123;
};

/** CSS `@layer`, from Chrome 99. Without it, layered rules are dropped */
export const supportsCascadeLayers = () =>
  typeof CSSLayerBlockRule !== "undefined";
