import { useLocalSearchParams } from "expo-router";

import RemoteView from "../../../components/RemoteView";

export default function Remote() {
  const { org, project, title, search } = useLocalSearchParams<{
    org: string;
    project: string;
    title?: string;
    search?: string;
  }>();
  return (
    <RemoteView
      path={`/app/${encodeURIComponent(org)}/${encodeURIComponent(project)}${search ?? ""}`}
      remember={{ org, project, title }}
      direct={{ org, project }}
    />
  );
}
