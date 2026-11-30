import { logger } from "@repo/observability";
import { Express, json } from "express";

import { verifyAppleIdentityToken } from "../utils/appleIdentityToken";
import { getRootPgPool } from "./installDatabasePools";
import { APP_ID } from "./installNativeAppLinks";
import { signInWithIdentity } from "./installPassportStrategy";

// Errors from link_or_register_user that are worth showing as they are
const USER_FACING_CODES = new Set(["EMLNK", "TAKEN", "VRFY3"]);

/**
 * Sign in with Apple from the phone app: it sends the identity token iOS gave
 * it, and gets a session cookie back, like password sign-in.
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

    // Apple only sends the name the first time someone signs in
    const name = [givenName, familyName]
      .filter((part) => typeof part === "string" && part.trim())
      .join(" ");

    try {
      await signInWithIdentity(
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
};
