import { registerAudioIPC } from "./audio/ipc";
import { registerAutoRecordIPC } from "./autoRecord/ipc";
import { registerCloudIPC } from "./cloud/ipc";
import { registerLinkedFilesIPC } from "./files/linked";
import { registerJoinIPC } from "./join";
import { registerLocalSetupIPC } from "./local";
import { registerNdiIPC } from "./ndi/ipc";
import { registerRuntimeIPC } from "./runtime/ipc";
import { registerScreensIPC } from "./screens/ipc";
import { registerSettingsIPC } from "./settings/ipc";
import { registerAppIPC } from "./shell/app-ipc";
import { registerPresentIPC } from "./shell/present-ipc";

export function registerIPC(): void {
  registerSettingsIPC();
  registerCloudIPC();
  registerRuntimeIPC();
  registerAppIPC();
  registerPresentIPC();
  registerNdiIPC();
  registerLocalSetupIPC();
  registerScreensIPC();
  registerJoinIPC();
  registerLinkedFilesIPC();
  registerAudioIPC();
  registerAutoRecordIPC();
}
