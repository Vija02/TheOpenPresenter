import { Express } from "express";

/**
 * The Google Cast receiver: the page a Chromecast opens when the phone app
 * casts. Its address is registered with Google for the app's receiver ID.
 *
 * The phone sends `{ type: "show", path, token? }` on NAMESPACE. The page
 * shows `path` (a /render page on this site) in a frame, signing in first
 * with `token`, a /qr-auth/handoff token. It replies `{ type: "status", path }`
 * after each show, and to `{ type: "hello" }`.
 */
export const CAST_NAMESPACE = "urn:x-cast:com.theopenpresenter.render";

const receiverPage = (nonce: string) => `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>TheOpenPresenter</title>
<script src="https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js"></script>
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  iframe { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; display: none; }
  #wait { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;
    font-family: system-ui, sans-serif; color: #fff; text-align: center; }
  #wait h1 { font-size: 3rem; font-weight: 600; margin: 0 0 1rem; }
  #wait p { font-size: 1.5rem; color: #aaa; margin: 0; }
</style>
</head>
<body>
<div id="wait"><h1>TheOpenPresenter</h1><p>Pick what to show on your phone</p></div>
<iframe id="output" allow="autoplay; fullscreen"></iframe>
<script nonce="${nonce}">
  var NS = ${JSON.stringify(CAST_NAMESPACE)};
  var RENDER_PATH = /^\\/render\\/[^/?#]+\\/[^/?#]+(\\?[^#]*)?$/;
  var context = cast.framework.CastReceiverContext.getInstance();
  var frame = document.getElementById("output");
  var current = null;

  function status(senderId) {
    context.sendCustomMessage(NS, senderId, { type: "status", path: current });
  }

  context.addCustomMessageListener(NS, function (event) {
    var msg = event.data || {};
    if (msg.type === "hello") return status(event.senderId);
    if (msg.type !== "show" || typeof msg.path !== "string" || !RENDER_PATH.test(msg.path)) return;

    current = msg.path;
    frame.src = msg.token
      ? "/qr-auth/login?persist-session=1&token=" + encodeURIComponent(msg.token) +
        "&next=" + encodeURIComponent(msg.path)
      : msg.path;
    frame.style.display = "block";
    document.getElementById("wait").style.display = "none";
    status(undefined);
  });

  var options = new cast.framework.CastReceiverOptions();
  // Keeps showing after the phone locks or leaves, until it stops casting
  options.disableIdleTimeout = true;
  // Nothing here plays media through Cast
  options.skipPlayersLoad = true;
  context.start(options);
</script>
</body>
</html>`;

export default (app: Express) => {
  app.get("/cast/receiver", (_req, res) => {
    // The Cast framework loads more of itself and talks to the device; the
    // site-wide policy would block that, and this page takes no input
    res.removeHeader("Content-Security-Policy");
    res.type("html").send(receiverPage(res.locals.nonce ?? ""));
  });
};
