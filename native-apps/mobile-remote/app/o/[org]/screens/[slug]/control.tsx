import { useLocalSearchParams } from "expo-router";
import { useEffect } from "react";

import { handleSiteLink, linkSearch } from "../../../../../lib/links";

export default function ScreenLink() {
  const params = useLocalSearchParams<{ org: string; slug: string }>();
  const { org, slug } = params;

  useEffect(() => {
    const search = linkSearch(params, ["org", "slug"]);
    handleSiteLink(`/o/${org}/screens/${slug}/control${search}`, {
      pathname: "/screen/[org]/[slug]",
      params: { org, slug, search },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
