import { supportsCascadeLayers } from "@repo/lib";

import { unlayerStylesheets } from "./stylesheets";

// Tailwind v4 puts every rule in @layer, which old TV browsers drop whole
if (!supportsCascadeLayers()) unlayerStylesheets();
