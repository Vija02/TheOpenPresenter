const { withAndroidManifest } = require("expo/config-plugins");

// Local servers and the iroh tunnel are plain http
function withCleartextTraffic(config) {
  return withAndroidManifest(config, (config) => {
    const androidManifest = config.modResults;

    const application = androidManifest.manifest.application?.[0];
    if (application) {
      application.$["android:usesCleartextTraffic"] = "true";
    }

    return config;
  });
}

module.exports = withCleartextTraffic;
