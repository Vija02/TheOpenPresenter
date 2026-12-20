import { router } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";

export default function BrowserReturn() {
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, []);
  return <View />;
}
