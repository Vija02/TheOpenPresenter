import { Express } from "express";

/**
 * Lets this site's links (e.g. QR codes) open the phone app. Apple and Google
 * fetch the .well-known files to check the app may handle them.
 *
 * NATIVE_APP_ANDROID_CERT_SHA256 is comma-separated: with Play App Signing,
 * list both the upload key and Google's key.
 */
export const APP_ID = "com.theopenpresenter.mobile";

// Not Expo Go's exp://, which would let a link here launch any bundle
const APP_SCHEME =
  /^(theopenpresenter-mobile|exp\+theopenpresenter-mobile):\/\//;

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const page = (title: string, heading: string, text: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>` +
  `<body style="font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1.5rem;text-align:center;color:#111">` +
  `<h1 style="font-size:1.5rem">${heading}</h1>` +
  `<p style="color:#555">${text}</p>` +
  `</body></html>`;

export default (app: Express) => {
  const teamId = process.env.NATIVE_APP_IOS_TEAM_ID?.trim();
  const androidCerts = list(process.env.NATIVE_APP_ANDROID_CERT_SHA256);

  app.get("/.well-known/apple-app-site-association", (_req, res) => {
    if (!teamId) {
      res.sendStatus(404);
      return;
    }
    res.json({
      applinks: {
        details: [
          {
            appIDs: [`${teamId}.${APP_ID}`],
            // Keep in step with Android's list in the app's app.json
            components: [
              { "/": "/open/*" },
              { "/": "/app/*" },
              { "/": "/o/*/screens/*/control" },
            ],
          },
        ],
      },
    });
  });

  app.get("/.well-known/assetlinks.json", (_req, res) => {
    if (androidCerts.length === 0) {
      res.sendStatus(404);
      return;
    }
    res.json([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: APP_ID,
          sha256_cert_fingerprints: androidCerts,
        },
      },
    ]);
  });

  // End of the app's "Sign in with browser"; hands the browser back to the app
  app.get("/native-app/return", (req, res) => {
    const to = req.query.to?.toString();
    if (to && APP_SCHEME.test(to)) {
      res.redirect(to);
      return;
    }
    res
      .type("html")
      .send(
        page(
          "Signed in",
          "You're signed in",
          "You can go back to the app now.",
        ),
      );
  });

  // Reached when the app isn't installed
  app.get(/^\/open(\/|$)/, (_req, res) => {
    res
      .type("html")
      .send(
        page(
          "TheOpenPresenter",
          "Open this on your phone",
          "This link opens in the TheOpenPresenter app on your phone. Install it, then scan the code again.",
        ),
      );
  });
};
