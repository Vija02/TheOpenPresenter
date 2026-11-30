import { generateKeyPairSync, sign } from "crypto";
import express from "express";
import session from "express-session";
import { Server } from "http";
import { AddressInfo } from "net";
import passport from "passport";
import { afterEach, describe, expect, it, vi } from "vitest";

import installAppleSignIn from "../src/middleware/installAppleSignIn";
import { setAppleKeysForTest } from "../src/utils/appleIdentityToken";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
setAppleKeysForTest([
  { ...publicKey.export({ format: "jwk" }), kid: "test-key" },
]);

const b64 = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const appleToken = (claims: Record<string, unknown> = {}) => {
  const head = `${b64({ alg: "RS256", kid: "test-key" })}.${b64({
    iss: "https://appleid.apple.com",
    aud: "com.theopenpresenter.mobile",
    exp: Math.floor(Date.now() / 1000) + 600,
    sub: "001234.abcd",
    email: "x@privaterelay.appleid.com",
    email_verified: "true",
    ...claims,
  })}`;
  return `${head}.${sign("RSA-SHA256", Buffer.from(head), privateKey).toString("base64url")}`;
};

let server: Server | null = null;
afterEach(() => {
  server?.close();
  server = null;
});

/** The database calls signInWithIdentity makes, answered by `linkResult` */
const start = async (linkResult: () => object) => {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes("link_or_register_user")) return { rows: [linkResult()] };
    if (sql.includes("insert into app_private.sessions")) {
      return { rows: [{ uuid: "session-1", user_id: "user-1" }] };
    }
    return { rows: [] };
  });
  passport.serializeUser((user: any, done) => done(null, user.session_id));
  const app = express();
  app.set("rootPgPool", { query });
  app.use(session({ secret: "test", resave: false, saveUninitialized: false }));
  app.use(passport.initialize());
  app.use(passport.session());
  installAppleSignIn(app);
  await new Promise<void>((resolve) => {
    server = app.listen(0, resolve);
  });
  const { port } = server!.address() as AddressInfo;
  const post = (body: object) =>
    fetch(`http://127.0.0.1:${port}/auth/apple/native`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  return { post, query };
};

describe("Sign in with Apple from the app", () => {
  it("signs in and returns a session cookie", async () => {
    const { post, query } = await start(() => ({ id: "user-1" }));
    const res = await post({
      identityToken: appleToken(),
      givenName: "Ada",
      familyName: "Lovelace",
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/connect\.sid=/);

    const link = query.mock.calls.find(([sql]) =>
      sql.includes("link_or_register_user"),
    ) as unknown as [string, unknown[]];
    const [userId, service, identifier, profile] = link[1];
    expect([userId, service, identifier]).toEqual([
      null,
      "apple",
      "001234.abcd",
    ]);
    expect(JSON.parse(profile as string)).toEqual({
      username: "Ada",
      name: "Ada Lovelace",
      email: "x@privaterelay.appleid.com",
      email_verified: true,
    });
  });

  it("rejects tokens it can't confirm with Apple", async () => {
    const { post, query } = await start(() => ({ id: "user-1" }));
    expect((await post({})).status).toBe(400);
    expect(
      (await post({ identityToken: appleToken({ aud: "com.other" }) })).status,
    ).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  it("passes on account errors people can act on", async () => {
    const { post } = await start(() => {
      throw Object.assign(new Error("An account with this email exists."), {
        code: "EMLNK",
      });
    });
    const res = await post({ identityToken: appleToken() });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "An account with this email exists.",
      code: "EMLNK",
    });
  });
});
