import { isAIConfigured } from "@repo/base-plugin/server";
import { Express, Request } from "express";
import { Server, createServer } from "http";
import serialize from "serialize-javascript";
import type { UserConfig } from "vite";
import { ViteExpress } from "vite-express";

import { getUpgradeHandlers } from "../app";
import { cacheHashedAssets } from "../utils/hashedAssets";
import { injectEndOfHead } from "../utils/injectHtml";
import { preventPageCaching } from "../utils/preventPageCaching";
import { DEV_NONCE } from "./shared";

// Hardcoded, so we'll want to make sure this is always up to date
const paths = [
  "/invitations",
  "/o",
  "/onboarding",
  "/org",
  "/setup",
  "/connect",
  "/qr",
  "/settings",
  "/forgot",
  "/login",
  "/register",
  "/reset",
  "/unsubscribe",
  "/verify",
  "/camera",
  "/admin",
];

export default async function installProjectManagement(
  app: Express,
  server: Server,
) {
  const fakeHttpServer = createServer();
  const viteExpress = new ViteExpress();

  viteExpress.config({
    mode: process.env.NODE_ENV === "production" ? "production" : "development",
    inlineViteConfig: {
      ...(process.env.NODE_ENV === "production"
        ? {}
        : {
            html: {
              cspNonce: DEV_NONCE,
            },
          }),
      root: `${__dirname}/../../../apps/project`,
      // Handle on these paths for express
      expressBase: paths,
      // We need this base to match one of the paths for asset serving. Otherwise, if we pass /, it'll be served on the root path.
      base: "/o",
      build: { outDir: "dist" },
      envDir: `${__dirname}/../../../`,
      server: {
        hmr: {
          server: fakeHttpServer,
        },
      },
    } as Partial<UserConfig> &
      InstanceType<typeof ViteExpress>["_State"]["viteConfig"],
    transformer,
  });

  viteExpress._State.staticOptions = {
    serveStatic: { redirect: false, setHeaders: cacheHashedAssets },
  };
  await viteExpress.bind(app, server);

  const upgradeHandler = fakeHttpServer.listeners("upgrade")[0] as any;
  if (upgradeHandler) {
    const upgradeHandlers = getUpgradeHandlers(app);
    upgradeHandlers.push({
      name: "Project Management Handler",
      check(req) {
        return paths.some((x) => req.url?.startsWith(x));
      },
      upgrade: upgradeHandler,
    });
  }
}

function transformer(html: string, req: Request) {
  preventPageCaching(req);

  const scripts = [];

  // Extra data
  const extraEnv = [
    {
      ROOT_URL: process.env.ROOT_URL,
      CSRF_TOKEN: req.csrfToken(),
      MEDIA_UPLOAD_CHUNK_SIZE: process.env.MEDIA_UPLOAD_CHUNK_SIZE,
      ENABLE_OTEL: !!process.env.OTLP_HOST ? "1" : undefined,
      ANALYTICS_KEY: process.env.ANALYTICS_KEY,
      ANALYTICS_HOST: process.env.ANALYTICS_HOST,
      ANALYTICS_UI_HOST: process.env.ANALYTICS_UI_HOST,
      ANALYTICS_REPLAY: process.env.ANALYTICS_REPLAY === "1" ? "1" : undefined,
      ANALYTICS_RENDERER_REPLAY:
        process.env.ANALYTICS_RENDERER_REPLAY === "1" ? "1" : undefined,
      AI_ENABLED: isAIConfigured() ? "1" : undefined,
      DEPLOYMENT_ENV: process.env.DEPLOYMENT_ENV,
      STRIPE_PUBLISHABLE_KEY: process.env.STRIPE_PUBLISHABLE_KEY,
      STRIPE_PRICE_ID_MONTHLY: process.env.STRIPE_PRICE_ID_MONTHLY,
      STRIPE_PRICE_ID_ANNUAL: process.env.STRIPE_PRICE_ID_ANNUAL,
      TURNSTILE_SITE_KEY: process.env.TURNSTILE_SITE_KEY,
      APPLE_SIGN_IN_ENABLED: process.env.APPLE_WEB_CLIENT_ID ? "1" : undefined,
    } as Record<string, string>,
  ].reduce((acc, val) => ({ ...acc, ...val }), {} as Record<string, string>);

  scripts.push(
    `<script nonce="INJECT_NONCE">window.__APP_DATA__ = ${serialize({ ...extraEnv })}</script>`,
  );

  return injectEndOfHead(html, scripts.join("\n")).replace(
    /INJECT_NONCE/g,
    req.res?.locals.nonce,
  );
}
