import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

const KEEP_AWAKE_KEY = "pref.keepAwake";

export function useKeepAwakePreference() {
  const [value, setValue] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem(KEEP_AWAKE_KEY)
      .then((v) => v !== null && setValue(v === "1"))
      .catch(() => {});
  }, []);
  const update = useCallback((next: boolean) => {
    setValue(next);
    AsyncStorage.setItem(KEEP_AWAKE_KEY, next ? "1" : "0").catch(() => {});
  }, []);
  return [value, update] as const;
}
