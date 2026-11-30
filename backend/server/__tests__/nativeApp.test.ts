import express from "express";
import { Server } from "http";
import { AddressInfo } from "net";
import { afterEach, describe, expect, it, vi } from "vitest";

import installNativeAppLinks from "../src/middleware/installNativeAppLinks";
import { sameSitePath } from "../src/utils/sameSitePath";

let server: Server | null = null;

afterEach(() => {
  server?.close();
  server = null;
  vi.unstubAllEnvs();
});

const start = async (env: Record<string, string> = {}) => {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const app = express();
  installNativeAppLinks(app);
  await new Promise<void>((resolve) => {
    server = app.listen(0, resolve);
  });
  const { port } = server!.address() as AddressInfo;
  return (path: string) =>
    fetch(`http://127.0.0.1:${port}${path}`, { redirect: "manual" });
};

describe("native app links", () => {
  it("serves nothing until configured", async () => {
    const get = await start({
      NATIVE_APP_IOS_TEAM_ID: "",
      NATIVE_APP_ANDROID_CERT_SHA256: "",
    });
    expect((await get("/.well-known/apple-app-site-association")).status).toBe(
      404,
    );
    expect((await get("/.well-known/assetlinks.json")).status).toBe(404);
  });

  it("lists the app and the links it opens", async () => {
    const get = await start({
      NATIVE_APP_IOS_TEAM_ID: "ABCDE12345",
      NATIVE_APP_ANDROID_CERT_SHA256: " AA:BB , CC:DD ,",
    });

    const apple = await get("/.well-known/apple-app-site-association");
    expect(apple.headers.get("content-type")).toMatch(/application\/json/);
    const details = (await apple.json()).applinks.details[0];
    expect(details.appIDs).toEqual(["ABCDE12345.com.theopenpresenter.mobile"]);
    expect(details.components.map((c: { "/": string }) => c["/"])).toEqual([
      "/open/*",
      "/app/*",
      "/o/*/screens/*/control",
    ]);

    const android = await (await get("/.well-known/assetlinks.json")).json();
    expect(android[0].target.package_name).toBe("com.theopenpresenter.mobile");
    expect(android[0].target.sha256_cert_fingerprints).toEqual([
      "AA:BB",
      "CC:DD",
    ]);
  });

  it("shows a page for /open links when the app isn't installed", async () => {
    const get = await start();
    const res = await get("/open/join?peer=abc");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("app on your phone");
    expect((await get("/opener")).status).toBe(404);
  });
});

describe("returning to the app after browser sign-in", () => {
  it("sends the browser back to the app", async () => {
    const get = await start();
    for (const to of [
      "theopenpresenter-mobile://auth",
      "exp+theopenpresenter-mobile://auth",
    ]) {
      const res = await get(`/native-app/return?to=${encodeURIComponent(to)}`);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(to);
    }
  });

  it("never redirects anywhere else", async () => {
    const get = await start();
    for (const to of [
      "exp://evil.example:8081",
      "https://evil.example",
      "javascript:alert(1)",
    ]) {
      const res = await get(`/native-app/return?to=${encodeURIComponent(to)}`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("You're signed in");
    }
  });
});

describe("sameSitePath", () => {
  it("keeps paths on this site", () => {
    expect(sameSitePath("/o")).toBe("/o");
    expect(sameSitePath("/native-app/return?to=x")).toBe(
      "/native-app/return?to=x",
    );
  });

  it("drops anything that leaves the site", () => {
    for (const value of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "evil",
      "",
      undefined,
      null,
    ]) {
      expect(sameSitePath(value)).toBeUndefined();
    }
  });
});
