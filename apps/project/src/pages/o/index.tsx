import { useInferLastSelectedOrganization } from "@/lib/useInferLastSelectedOrganization";
import { useSharedQuery } from "@repo/graphql";
import { ClientOnly } from "@repo/ui";
import { useEffect } from "react";
import { useLocation, useSearchParams } from "wouter";

const OrganizationIndexWrapper = () => {
  return (
    <ClientOnly loadingComponent={<div>Redirecting...</div>}>
      <OrganizationIndex />
    </ClientOnly>
  );
};

const OrganizationIndex = () => {
  const query = useSharedQuery();
  const { fetching: loading, data } = query[0];
  const [, navigate] = useLocation();
  const [params] = useSearchParams();

  const lastSelectedOrganization = useInferLastSelectedOrganization(query);

  useEffect(() => {
    if (!loading) {
      if (data?.currentUser) {
        if (lastSelectedOrganization) {
          // `?to=` is for links that don't know the organization, like in emails
          const rest = new URLSearchParams(params);
          const to = rest.get("to");
          rest.delete("to");
          const page = to ? `/${to}${rest.size ? `?${rest}` : ""}` : "";
          navigate(`/o/${lastSelectedOrganization.slug}${page}`, {
            replace: true,
          });
        } else {
          navigate(`/onboarding`, { replace: true });
        }
      } else {
        // If not logged in
        const login = params.has("to")
          ? `/login?next=${encodeURIComponent(`/o?${params}`)}`
          : "/login";
        navigate(`/logout?next=${encodeURIComponent(login)}`, {
          replace: true,
        });
      }
    }
  }, [lastSelectedOrganization, navigate, data?.currentUser, loading, params]);

  return <div>Redirecting...</div>;
};

export default OrganizationIndexWrapper;
