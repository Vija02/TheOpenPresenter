module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== "development") return config;

  return {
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
  };
};
