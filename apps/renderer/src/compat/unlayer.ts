// Tailwind's layers are already in source order, so this cascades the same
export const unlayer = (css: string) => {
  let out = "";
  // true where the brace opened a @layer block we removed
  const opened: boolean[] = [];
  let quote: string | null = null;
  for (let i = 0; i < css.length; i++) {
    const c = css[i]!;
    if (quote) {
      out += c;
      if (c === "\\") out += css[++i] ?? "";
      else if (c === quote) quote = null;
      continue;
    }
    // Tailwind escapes selectors, e.g. .content-\[\'x\'\]
    if (c === "\\") {
      out += c + (css[++i] ?? "");
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      out += c;
      continue;
    }
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 1;
      continue;
    }
    if (c === "@" && css.startsWith("@layer", i)) {
      const brace = css.indexOf("{", i);
      const semi = css.indexOf(";", i);
      if (semi >= 0 && (brace < 0 || semi < brace)) {
        // `@layer a, b;` only sets the order
        i = semi;
        continue;
      }
      if (brace >= 0) {
        opened.push(true);
        i = brace;
        continue;
      }
    }
    if (c === "{") opened.push(false);
    if (c === "}" && opened.pop()) continue;
    out += c;
  }
  return out;
};
