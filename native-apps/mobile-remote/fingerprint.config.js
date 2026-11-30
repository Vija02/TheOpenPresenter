/** @type {import('expo/fingerprint').Config} */
module.exports = {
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
