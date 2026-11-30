import { Redirect, useLocalSearchParams } from "expo-router";

// The real join screen comes later as an OTA update
export default function OpenLink() {
  const { path, peer } = useLocalSearchParams<{
    path: string[];
    peer?: string;
  }>();
  const action = Array.isArray(path) ? path[0] : path;

  if (__DEV__ && action === "join" && peer) {
    return <Redirect href={{ pathname: "/dev-iroh", params: { peer } }} />;
  }
  return <Redirect href="/" />;
}
