/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: "broadcast-upload",
  name: "broadcast",
  displayName: "TheOpenPresenter",
  bundleIdentifier: ".broadcast",
  deploymentTarget: "15.1",
  entitlements: {
    "com.apple.security.application-groups": [
      `group.${config.ios.bundleIdentifier}`,
    ],
  },
});
