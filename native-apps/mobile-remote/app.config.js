// From the Google Cast console. Set CAST_RECEIVER_APP_ID to test another receiver
const castReceiverAppId =
  process.env.CAST_RECEIVER_APP_ID?.trim() || "933BCAA7";

const withCast = (config) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    [
      "react-native-google-cast",
      {
        receiverAppId: castReceiverAppId,
        expandedController: false,
        // 23+ needs compileSdk 37 and a newer Android Gradle plugin
        androidPlayServicesCastFrameworkVersion: "22.3.1",
      },
    ],
  ],
  extra: { ...config.extra, castReceiverAppId },
});

module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== "development") return withCast(config);

  return withCast({
    ...config,
    name: "TOP Dev",
    ios: {
      ...config.ios,
      bundleIdentifier: `${config.ios.bundleIdentifier}.dev`,
      associatedDomains: [],
    },
    android: {
      ...config.android,
      package: `${config.android.package}.dev`,
      intentFilters: [],
    },
  });
};
