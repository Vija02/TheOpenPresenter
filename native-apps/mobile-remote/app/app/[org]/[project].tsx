import { useLocalSearchParams } from "expo-router";
import { useEffect } from "react";

import { handleSiteLink, linkSearch } from "../../../lib/links";

export default function RemoteLink() {
  const params = useLocalSearchParams<{ org: string; project: string }>();
  const { org, project } = params;

  useEffect(() => {
    const search = linkSearch(params, ["org", "project"]);
    handleSiteLink(`/app/${org}/${project}${search}`, {
      pathname: "/remote/[org]/[project]",
      params: { org, project, search },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
