/** @type {import('expo/fingerprint').Config} */
module.exports = {
  // Generated during builds (prebuild, and the Rust library for iOS). Without
  // git, as on EAS, these would otherwise change the fingerprint there only.
  ignorePaths: [
    "ios/**/*",
    "android/**/*",
    "modules/top-iroh/ios/TopIrohFFI.xcframework/**/*",
  ],
  // Rust changes need a new build, so must change the OTA runtime version
  extraSources: [
    { type: "dir", filePath: "modules/top-iroh/rust/src", reasons: ["iroh"] },
    {
      type: "file",
      filePath: "modules/top-iroh/rust/Cargo.toml",
      reasons: ["iroh"],
    },
    {
      type: "file",
      filePath: "modules/top-iroh/rust/Cargo.lock",
      reasons: ["iroh"],
    },
    { type: "dir", filePath: "../studio-helper/src", reasons: ["iroh"] },
  ],
};
