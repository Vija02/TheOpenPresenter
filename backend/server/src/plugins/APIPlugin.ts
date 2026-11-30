import { makePluginByCombiningPlugins } from "graphile-utils";

import activeDevicePlugin from "../api/activeDevice";
import clientPlugin from "../api/clientPlugin";
import cloudPlugin from "../api/cloud";
import fontsPlugin from "../api/fonts";
import mediaPlugin from "../api/media";
import { pluginKeyPress } from "../api/pluginKeyPress";
import { pluginMeta } from "../api/pluginMeta";
import { createSampleProject } from "../api/sampleProject";
import screenControlPlugin from "../api/screen";
import { createTryItProject } from "../api/tryItProject";

export default makePluginByCombiningPlugins(
  pluginMeta,
  pluginKeyPress,
  screenControlPlugin,
  createSampleProject,
  createTryItProject,
  ...clientPlugin,
  ...activeDevicePlugin,
  ...mediaPlugin,
  ...cloudPlugin,
  ...fontsPlugin,
);
