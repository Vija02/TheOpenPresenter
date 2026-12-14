import "graphile-worker";

import { MetricsPlugin } from "./metrics";

// Lands in dist/, where `yarn gw` runs, so graphile-worker finds it
const preset: GraphileConfig.Preset = {
  plugins: [MetricsPlugin],
};

export default preset;
