import { describe, expect, it } from "vitest";

import { unlayer } from "../unlayer";

describe("unlayer", () => {
  it("takes rules out of their layers, in order", () => {
    const css =
      "@layer theme, base, utilities;" +
      "@layer base{body{margin:0}}" +
      "@layer utilities{.opacity-0{opacity:0}@media (min-width:1px){.a{b:c}}}" +
      ".plain{color:red}";

    expect(unlayer(css)).toBe(
      "body{margin:0}" +
        ".opacity-0{opacity:0}@media (min-width:1px){.a{b:c}}" +
        ".plain{color:red}",
    );
  });

  it("keeps nested at-rules inside a layer", () => {
    expect(
      unlayer("@layer properties{@supports (x:y){*{--tw-a:initial}}}"),
    ).toBe("@supports (x:y){*{--tw-a:initial}}");
  });

  it("leaves braces and @layer in strings alone", () => {
    const css = '.a::before{content:"@layer x{"}';
    expect(unlayer(`@layer base{${css}}`)).toBe(css);
  });

  it("leaves escaped quotes and braces in selectors alone", () => {
    const css = ".content-\\[\\'x\\'\\]::before{content:'x'}.a\\{{b:c}";
    expect(unlayer(`@layer utilities{${css}}`)).toBe(css);
  });

  it("drops comments", () => {
    expect(unlayer("/* @layer a{ */.a{b:c}")).toBe(".a{b:c}");
  });
});
