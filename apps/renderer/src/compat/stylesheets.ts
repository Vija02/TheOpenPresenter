import { unlayer } from "./unlayer";

const fixStyle = (style: HTMLStyleElement) => {
  const text = style.textContent ?? "";
  if (text.includes("@layer")) style.textContent = unlayer(text);
};

const fixLink = async (link: HTMLLinkElement) => {
  if (link.dataset.unlayered) return;
  link.dataset.unlayered = "1";
  try {
    const text = await (await fetch(link.href)).text();
    if (!text.includes("@layer")) return;
    const style = document.createElement("style");
    style.textContent = unlayer(text);
    style.media = link.media;
    link.after(style);
    link.media = "not all";
  } catch {
    // Keep the original: some of it still applies
  }
};

const fix = (node: Node) => {
  if (node instanceof HTMLStyleElement) fixStyle(node);
  else if (node instanceof HTMLLinkElement && node.rel === "stylesheet") {
    void fixLink(node);
  }
};

export const unlayerStylesheets = () => {
  document.querySelectorAll("style, link[rel=stylesheet]").forEach(fix);
  new MutationObserver((records) => {
    for (const record of records) {
      // Dev reloads swap the text of an existing <style>
      const parent =
        record.target instanceof HTMLStyleElement
          ? record.target
          : record.target.parentNode;
      if (parent instanceof HTMLStyleElement) fixStyle(parent);
      record.addedNodes.forEach(fix);
    }
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
};
