import { requireOptionalNativeModule } from "expo-modules-core";

type NativeModule = {
  evaluate(viewTag: number, script: string): Promise<boolean>;
};

// Android only, and missing in older builds
const native = requireOptionalNativeModule<NativeModule>("TopWebView");

export async function evaluateInWebView(
  viewTag: number,
  script: string,
): Promise<boolean> {
  if (!native) return false;
  return native.evaluate(viewTag, script).catch(() => false);
}
