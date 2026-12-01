import { JsonWebKey, createPublicKey, verify } from "crypto";

const APPLE_ISSUER = "https://appleid.apple.com";
const APPLE_KEYS_URL = "https://appleid.apple.com/auth/keys";

export type AppleIdentity = {
  /** Stable per app (team), even if the user hides their email */
  sub: string;
  email?: string;
  emailVerified: boolean;
  /** Echoes the nonce sent with a web sign-in request */
  nonce?: string;
};

type AppleKey = JsonWebKey & { kid: string };

let cachedKeys: AppleKey[] = [];

async function fetchKeys() {
  const res = await fetch(APPLE_KEYS_URL);
  if (!res.ok) throw new Error(`Apple keys: HTTP ${res.status}`);
  cachedKeys = ((await res.json()) as { keys: AppleKey[] }).keys;
}

async function keyFor(kid: string) {
  let key = cachedKeys.find((k) => k.kid === kid);
  // Apple rotates keys; refetch once when we see a new one
  if (!key) {
    await fetchKeys();
    key = cachedKeys.find((k) => k.kid === kid);
  }
  return key;
}

const decodePart = (part: string) =>
  JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

/** Checks a Sign in with Apple identity token was issued by Apple for `audience`. */
export async function verifyAppleIdentityToken(
  token: string,
  audience: string,
  now = Date.now(),
): Promise<AppleIdentity> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed token");
  const [headerPart, payloadPart, signaturePart] = parts as [
    string,
    string,
    string,
  ];
  const header = decodePart(headerPart);
  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new Error("Unexpected token algorithm");
  }

  const jwk = await keyFor(header.kid);
  if (!jwk) throw new Error("Unknown signing key");
  const valid = verify(
    "RSA-SHA256",
    Buffer.from(`${headerPart}.${payloadPart}`),
    createPublicKey({ key: jwk, format: "jwk" }),
    Buffer.from(signaturePart, "base64url"),
  );
  if (!valid) throw new Error("Bad signature");

  const claims = decodePart(payloadPart);
  if (claims.iss !== APPLE_ISSUER) throw new Error("Wrong issuer");
  if (claims.aud !== audience) throw new Error("Wrong audience");
  if (typeof claims.exp !== "number" || claims.exp * 1000 < now) {
    throw new Error("Token expired");
  }
  if (typeof claims.sub !== "string" || !claims.sub) {
    throw new Error("Missing subject");
  }

  return {
    sub: claims.sub,
    email: typeof claims.email === "string" ? claims.email : undefined,
    // A string in some tokens, a boolean in others
    emailVerified:
      claims.email_verified === true || claims.email_verified === "true",
    nonce: typeof claims.nonce === "string" ? claims.nonce : undefined,
  };
}

/** For tests */
export const setAppleKeysForTest = (keys: AppleKey[]) => {
  cachedKeys = keys;
};
