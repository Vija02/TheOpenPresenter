import { logger } from "@repo/observability";
import { parse as parseCookies } from "cookie";
import { randomBytes } from "crypto";
import { Express, Request, json, urlencoded } from "express";
import { Pool } from "pg";

import {
  AppleIdentity,
  verifyAppleIdentityToken,
} from "../utils/appleIdentityToken";
import { getRootPgPool } from "./installDatabasePools";
import { APP_ID } from "./installNativeAppLinks";
import { setReturnTo, signInWithIdentity } from "./installPassportStrategy";

// Errors from link_or_register_user that are worth showing as they are
const USER_FACING_CODES = new Set(["EMLNK", "TAKEN", "VRFY3"]);

const APPLE_AUTHORIZE_URL = "https://appleid.apple.com/auth/authorize";
export const APPLE_CALLBACK_PATH = "/auth/apple/callback";
const RESULT_COOKIE = "apple_auth";

declare module "express-session" {
  interface SessionData {
    appleAuth?: { state: string; nonce: string };
  }
}

const signInWithApple = (
  rootPgPool: Pool,
  req: Request,
  identity: AppleIdentity,
  givenName?: unknown,
  familyName?: unknown,
) => {
  // Apple only sends the name the first time someone signs in
  const name = [givenName, familyName]
    .filter((part) => typeof part === "string" && part.trim())
    .join(" ");

  return signInWithIdentity(
    rootPgPool,
    req,
    "apple",
    {
      id: identity.sub,
      displayName: name,
      username: typeof givenName === "string" ? givenName : undefined,
      email: identity.email ?? "",
      profile: {
        email: identity.email,
        email_verified: identity.emailVerified,
      },
    },
    {},
  );
};

/**
 * Sign in with Apple. The phone app sends the identity token iOS gave it; the
 * website goes through Apple's sign-in page.
 */
export default (app: Express) => {
  const rootPgPool = getRootPgPool(app);

  app.post("/auth/apple/native", json({ limit: "16kb" }), async (req, res) => {
    const { identityToken, givenName, familyName } = req.body ?? {};
    if (typeof identityToken !== "string") {
      res.status(400).json({ error: "Missing identity token" });
      return;
    }

    let identity;
    try {
      identity = await verifyAppleIdentityToken(identityToken, APP_ID);
    } catch (e) {
      logger.warn({ err: e }, "Rejected Sign in with Apple token");
      res.status(401).json({ error: "Couldn't confirm that with Apple." });
      return;
    }

    try {
      await signInWithApple(rootPgPool, req, identity, givenName, familyName);
      res.json({ ok: true });
    } catch (e: any) {
      if (USER_FACING_CODES.has(e?.code)) {
        res.status(409).json({ error: e.message, code: e.code });
        return;
      }
      logger.error({ err: e }, "Sign in with Apple failed");
      res.status(500).json({ error: "Couldn't sign in. Try again." });
    }
  });

  // The website's Services ID; its sign-in must use the app's ID as its
  // primary App ID so both give the same user id
  const webClientId = process.env.APPLE_WEB_CLIENT_ID?.trim();
  if (!webClientId) return;

  app.get("/auth/apple", setReturnTo, (req, res) => {
    const state = JSON.stringify({
      persistSession: req.query["persist-session"] === "1",
      csrf: randomBytes(16).toString("base64url"),
    });
    const nonce = randomBytes(16).toString("base64url");
    req.session.appleAuth = { state, nonce };

    const params = new URLSearchParams({
      client_id: webClientId,
      redirect_uri: `${process.env.ROOT_URL}${APPLE_CALLBACK_PATH}`,
      response_type: "code id_token",
      response_mode: "form_post",
      scope: "name email",
      state,
      nonce,
    });
    req.session.save(() => res.redirect(`${APPLE_AUTHORIZE_URL}?${params}`));
  });

  // Apple posts back cross-site, so our lax session cookie isn't sent. Park
  // the result in a cookie and redirect, so the next request has the session.
  // Nothing here is trusted until the GET checks it.
  app.post(
    APPLE_CALLBACK_PATH,
    urlencoded({ extended: false, limit: "16kb" }),
    (req, res) => {
      const { id_token, user, error } = req.body ?? {};
      res.cookie(RESULT_COOKIE, JSON.stringify({ id_token, user, error }), {
        httpOnly: true,
        sameSite: "lax",
        secure: req.secure,
        path: APPLE_CALLBACK_PATH,
        maxAge: 5 * 60 * 1000,
      });
      // state carries persistSession, which getShouldPersistSession reads
      const state = typeof req.body?.state === "string" ? req.body.state : "";
      res.redirect(
        303,
        `${APPLE_CALLBACK_PATH}?state=${encodeURIComponent(state)}`,
      );
    },
  );

  app.get(APPLE_CALLBACK_PATH, async (req, res) => {
    res.clearCookie(RESULT_COOKIE, { path: APPLE_CALLBACK_PATH });
    const expected = req.session?.appleAuth;
    if (req.session) delete req.session.appleAuth;

    let result: { id_token?: unknown; user?: unknown; error?: unknown } = {};
    try {
      result = JSON.parse(
        parseCookies(req.headers.cookie ?? "")[RESULT_COOKIE] ?? "{}",
      );
    } catch {}

    if (
      !expected ||
      req.query.state !== expected.state ||
      typeof result.id_token !== "string"
    ) {
      if (result.error && result.error !== "user_cancelled_authorize") {
        logger.warn({ error: result.error }, "Sign in with Apple failed");
      }
      res.redirect("/login");
      return;
    }

    let identity;
    try {
      identity = await verifyAppleIdentityToken(result.id_token, webClientId);
      if (identity.nonce !== expected.nonce) throw new Error("Wrong nonce");
    } catch (e) {
      logger.warn({ err: e }, "Rejected Sign in with Apple token");
      res.redirect("/login");
      return;
    }

    let name: { firstName?: unknown; lastName?: unknown } = {};
    try {
      if (typeof result.user === "string") {
        name = JSON.parse(result.user).name ?? {};
      }
    } catch {}

    try {
      await signInWithApple(
        rootPgPool,
        req,
        identity,
        name.firstName,
        name.lastName,
      );
    } catch (e: any) {
      if (e?.code === "EMLNK" || e?.code === "EMTKN") {
        res.redirect(`/login?error=${e.code}`);
        return;
      }
      logger.error({ err: e }, "Sign in with Apple failed");
      res.redirect("/login");
      return;
    }

    const returnTo = req.session?.returnTo;
    if (req.session) delete req.session.returnTo;
    res.redirect(returnTo || "/o");
  });
};
