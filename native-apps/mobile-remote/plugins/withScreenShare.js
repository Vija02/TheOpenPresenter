const {
  AndroidConfig,
  withDangerousMod,
  withMainApplication,
  withStringsXml,
} = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

function withScreenShare(config) {
  // Set directly, not in a mod, so @bacons/apple-targets sees the App Group
  const bundleId = config.ios.bundleIdentifier;
  const appGroup = `group.${bundleId}`;
  config.ios.entitlements = {
    ...config.ios.entitlements,
    "com.apple.security.application-groups": [appGroup],
  };
  // Read by react-native-webrtc to open the picker on targets/broadcast
  config.ios.infoPlist = {
    ...config.ios.infoPlist,
    RTCScreenSharingExtension: `${bundleId}.broadcast`,
  };

  config = AndroidConfig.Permissions.withPermissions(config, [
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION",
  ]);

  // Android 10+ needs a mediaProjection foreground service to capture
  config = withMainApplication(config, (config) => {
    let src = config.modResults.contents;
    if (!src.includes("WebRTCModuleOptions")) {
      src = src.replace(
        /^(package [^\n]+\n)/,
        "$1\nimport com.oney.WebRTCModule.WebRTCModuleOptions\n",
      );
      src = src.replace(
        /(override fun onCreate\(\) \{\n\s*super\.onCreate\(\)\n)/,
        "$1    WebRTCModuleOptions.getInstance().enableMediaProjectionService = true\n",
      );
      if (!src.includes("enableMediaProjectionService")) {
        throw new Error("withScreenShare: couldn't patch MainApplication.kt");
      }
    }
    config.modResults.contents = src;
    return config;
  });

  // The library's notification crashes without drawable/ic_notification
  config = withDangerousMod(config, [
    "android",
    async (config) => {
      const dir = path.join(
        config.modRequest.platformProjectRoot,
        "app/src/main/res/drawable",
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "ic_notification.xml"), ICON);
      return config;
    },
  ]);

  return withStringsXml(config, (config) => {
    const set = (name, value) =>
      (config.modResults = AndroidConfig.Strings.setStringItem(
        [{ $: { name, translatable: "false" }, _: value }],
        config.modResults,
      ));
    set("media_projection_notification_title", "Sharing your screen");
    set(
      "media_projection_notification_text",
      "Your screen is showing on the presentation.",
    );
    set("ongoing_notification_channel_name", "Screen sharing");
    return config;
  });
}

const ICON = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
  <path
      android:fillColor="#FFFFFFFF"
      android:pathData="M21,3L3,3c-1.1,0 -2,0.9 -2,2v12c0,1.1 0.9,2 2,2h5v2h8v-2h5c1.1,0 1.99,-0.9 1.99,-2L23,5c0,-1.1 -0.9,-2 -2,-2zM21,17L3,17L3,5h18v12z"/>
</vector>
`;

module.exports = withScreenShare;
