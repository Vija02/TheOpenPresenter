import { generateKeyPairSync, sign } from "crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  setAppleKeysForTest,
  verifyAppleIdentityToken,
} from "../src/utils/appleIdentityToken";

const AUDIENCE = "com.theopenpresenter.mobile";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key" };

const b64 = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const makeToken = (
  claims: Record<string, unknown>,
  { kid = "test-key", key = privateKey } = {},
) => {
  const head = `${b64({ alg: "RS256", kid })}.${b64({
    iss: "https://appleid.apple.com",
    aud: AUDIENCE,
    exp: Math.floor(Date.now() / 1000) + 600,
    sub: "001234.abcd",
    ...claims,
  })}`;
  return `${head}.${sign("RSA-SHA256", Buffer.from(head), key).toString("base64url")}`;
};

afterEach(() => {
  vi.unstubAllGlobals();
  setAppleKeysForTest([]);
});

describe("verifyAppleIdentityToken", () => {
  it("accepts a token Apple signed for this app", async () => {
    setAppleKeysForTest([jwk]);
    const identity = await verifyAppleIdentityToken(
      makeToken({
        email: "a@privaterelay.appleid.com",
        email_verified: "true",
      }),
      AUDIENCE,
    );
    expect(identity).toEqual({
      sub: "001234.abcd",
      email: "a@privaterelay.appleid.com",
      emailVerified: true,
    });
  });

  it("rejects tokens for another app, from elsewhere, or expired", async () => {
    setAppleKeysForTest([jwk]);
    const cases = [
      makeToken({ aud: "com.example.other" }),
      makeToken({ iss: "https://evil.example" }),
      makeToken({ exp: Math.floor(Date.now() / 1000) - 1 }),
      makeToken({ sub: "" }),
    ];
    for (const token of cases) {
      await expect(verifyAppleIdentityToken(token, AUDIENCE)).rejects.toThrow();
    }
  });

  it("rejects a token signed by someone else", async () => {
    setAppleKeysForTest([jwk]);
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
    await expect(
      verifyAppleIdentityToken(
        makeToken({}, { key: other.privateKey }),
        AUDIENCE,
      ),
    ).rejects.toThrow("Bad signature");
  });

  it("fetches Apple's keys when it sees a new one", async () => {
    const fetchMock = vi.fn(async () => Response.json({ keys: [jwk] }));
    vi.stubGlobal("fetch", fetchMock);
    await verifyAppleIdentityToken(makeToken({}), AUDIENCE);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await expect(
      verifyAppleIdentityToken(makeToken({}, { kid: "unknown" }), AUDIENCE),
    ).rejects.toThrow("Unknown signing key");
  });

  it("treats a missing or false email_verified as unverified", async () => {
    setAppleKeysForTest([jwk]);
    for (const email_verified of [undefined, false, "false"]) {
      const identity = await verifyAppleIdentityToken(
        makeToken({ email: "a@b.com", email_verified }),
        AUDIENCE,
      );
      expect(identity.emailVerified).toBe(false);
    }
  });
});
