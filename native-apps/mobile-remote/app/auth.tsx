import { router } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";

// The login screen already handles this link; just step back
export default function AuthReturn() {
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, []);
  return <View />;
}
