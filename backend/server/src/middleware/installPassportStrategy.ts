import { Express, Request, RequestHandler } from "express";
import passport from "passport";
import { Pool } from "pg";

import { getRootPgPool } from "./installDatabasePools";
import { applySessionMaxAge, getShouldPersistSession } from "./installSession";

interface DbSession {
  uuid: string;
  user_id: string;
  created_at: Date;
  last_active: Date;
}

export interface UserSpec {
  id: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
  email: string;
  profile?: any;
  auth?: any;
}

export type GetUserInformationFunction = (
  profile: any,
  accessToken: string,
  refreshToken: string,
  extra: any,
  req: Request,
) => UserSpec | Promise<UserSpec>;

/*
 * Add returnTo property using [declaration merging](https://www.typescriptlang.org/docs/handbook/declaration-merging.html).
 */
declare module "express-session" {
  interface SessionData {
    returnTo?: string;
  }
}

/*
 * Stores where to redirect the user to on authentication success.
 * Tries to avoid redirect loops or malicious redirects.
 */
export const setReturnTo: RequestHandler = (req, _res, next) => {
  const BLOCKED_REDIRECT_PATHS = /^\/+(|auth.*|logout)(\?.*)?$/;
  if (!req.session) {
    next();
    return;
  }
  const returnTo =
    (req.query && req.query.next && String(req.query.next)) ||
    req.session.returnTo;
  if (
    returnTo &&
    returnTo[0] === "/" &&
    returnTo[1] !== "/" && // Prevent protocol-relative URLs
    !returnTo.match(BLOCKED_REDIRECT_PATHS)
  ) {
    req.session.returnTo = returnTo;
  } else {
    delete req.session.returnTo;
  }
  next();
};

/**
 * Links `userInformation` to the signed-in user, or signs in (registering if
 * needed), then logs the request in.
 */
export async function signInWithIdentity(
  rootPgPool: Pool,
  req: Request,
  service: string,
  userInformation: UserSpec,
  authDetails: Record<string, unknown>,
): Promise<{ session_id: string }> {
  if (!userInformation.id) {
    throw new Error(`getUserInformation must return a unique id for each user`);
  }
  let session: DbSession | null | undefined = null;
  if (req.user && req.user.session_id) {
    ({
      rows: [session],
    } = await rootPgPool.query<DbSession>(
      "select * from app_private.sessions where uuid = $1",
      [req.user.session_id],
    ));
  }
  const {
    rows: [user],
  } = await rootPgPool.query(
    `select * from app_private.link_or_register_user($1, $2, $3, $4, $5)`,
    [
      session ? session.user_id : null,
      service,
      userInformation.id,
      JSON.stringify({
        username: userInformation.username,
        avatar_url: userInformation.avatarUrl,
        email: userInformation.email,
        name: userInformation.displayName,
        ...userInformation.profile,
      }),
      JSON.stringify({ ...authDetails, ...userInformation.auth }),
    ],
  );
  if (!user || !user.id) {
    throw Object.assign(new Error("Registration failed"), {
      code: "FFFFF",
    });
  }
  if (!session) {
    ({
      rows: [session],
    } = await rootPgPool.query<DbSession>(
      `insert into app_private.sessions (user_id) values ($1) returning *`,
      [user.id],
    ));
  }
  if (!session) {
    throw Object.assign(new Error("Failed to create session"), {
      code: "FFFFF",
    });
  }
  const sessionId = session.uuid;
  applySessionMaxAge(req);
  await new Promise<void>((resolve) =>
    req.login(
      { session_id: sessionId },
      { session: true, keepSessionInfo: true },
      () => resolve(),
    ),
  );
  return { session_id: sessionId };
}

export default (
  app: Express,
  service: string,
  Strategy: new (...args: any) => passport.Strategy,
  strategyConfig: any,
  authenticateConfig: any,
  getUserInformation: GetUserInformationFunction,
  tokenNames = ["accessToken", "refreshToken"],
  {
    preRequest = (_req: Request) => {},
    postRequest = (_req: Request) => {},
  } = {},
) => {
  const rootPgPool = getRootPgPool(app);

  passport.use(
    new Strategy(
      {
        ...strategyConfig,
        callbackURL: `${process.env.ROOT_URL}/auth/${service}/callback`,
        passReqToCallback: true,
      },
      async (
        req: Request,
        accessToken: string,
        refreshToken: string,
        extra: any,
        profile: any,
        done: (error: any, user?: any) => void,
      ) => {
        try {
          const userInformation = await getUserInformation(
            profile,
            accessToken,
            refreshToken,
            extra,
            req,
          );
          const user = await signInWithIdentity(
            rootPgPool,
            req,
            service,
            userInformation,
            {
              [tokenNames[0] as string]: accessToken,
              [tokenNames[1] as string]: refreshToken,
            },
          );
          done(null, user);
        } catch (e: any) {
          done(e);
        }
      },
    ),
  );

  app.get(`/auth/${service}`, setReturnTo, async (req, res, next) => {
    try {
      await preRequest(req);
    } catch (e: any) {
      next(e);
      return;
    }

    const shouldPersistCookie = getShouldPersistSession(req);

    const realAuthDetails =
      typeof authenticateConfig === "function"
        ? authenticateConfig(req)
        : authenticateConfig;
    const step1Middleware = passport.authenticate(service, {
      ...(shouldPersistCookie
        ? {
            state: JSON.stringify({ persistSession: shouldPersistCookie }),
          }
        : {}),
      ...realAuthDetails,
    });
    step1Middleware(req, res, next);
  });

  const step2Middleware = passport.authenticate(service, {
    failureRedirect: "/login",
    successReturnToOrRedirect: "/o",
    keepSessionInfo: true,
  });

  app.get(`/auth/${service}/callback`, async (req, res, next) => {
    try {
      await postRequest(req);
    } catch (e: any) {
      next(e);
      return;
    }
    step2Middleware(req, res, (err?: any) => {
      if (err?.code === "EMLNK" || err?.code === "EMTKN") {
        res.redirect(`/login?error=${err.code}`);
        return;
      }
      next(err);
    });
  });
};
