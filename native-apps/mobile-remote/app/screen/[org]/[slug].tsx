import { useLocalSearchParams } from "expo-router";

import RemoteView from "../../../components/RemoteView";

export default function ScreenControl() {
  // Not `screen`: Expo Router reserves that param name
  const { org, slug, search } = useLocalSearchParams<{
    org: string;
    slug: string;
    search?: string;
  }>();
  return (
    <RemoteView
      path={`/o/${encodeURIComponent(org)}/screens/${encodeURIComponent(slug)}/control${search ?? ""}`}
    />
  );
}
