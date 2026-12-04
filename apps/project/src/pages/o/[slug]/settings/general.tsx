import { SharedOrgLayout } from "@/components/SharedOrgLayout";
import { organizationTypeOptions } from "@/lib/organizationType";
import { timeZoneOptions } from "@/lib/timeZones";
import {
  useOrganizationLoading,
  useOrganizationSlug,
} from "@/lib/permissionHooks/organization";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Exact,
  OrganizationSettingsGeneralPageQuery,
  OrganizationSettingsGeneralPageQueryVariables,
  OrganizationType,
  useOrganizationSettingsGeneralPageQuery,
  useUpdateOrganizationMutation,
} from "@repo/graphql";
import { extractError } from "@repo/lib";
import {
  Alert,
  Button,
  CheckboxControl,
  Form,
  InputControl,
  OptionControl,
  SelectControl,
} from "@repo/ui";
import { useCallback, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "react-toastify";
import { UseQueryResponse } from "urql";
import { useLocation } from "wouter";
import * as z from "zod";

const OrganizationSettingsIndexPage = () => {
  const slug = useOrganizationSlug();
  const query = useOrganizationSettingsGeneralPageQuery({
    variables: { slug },
  });

  const organizationLoadingElement = useOrganizationLoading(query);

  return (
    <SharedOrgLayout title="Organization Settings" sharedOrgQuery={query}>
      {organizationLoadingElement || (
        <OrganizationSettingsIndexPageInner query={query} />
      )}
    </SharedOrgLayout>
  );
};

type PropTypes = {
  query: UseQueryResponse<
    OrganizationSettingsGeneralPageQuery,
    Exact<OrganizationSettingsGeneralPageQueryVariables>
  >;
};

const formSchema = z.object({
  name: z.string().min(1, "Organization name must not be empty"),
  slug: z.string().min(2, "Slug must be at least 2 characters long"),
  isPublic: z.boolean().optional(),
  organizationType: z.enum(OrganizationType, {
    error: "Please choose what kind of organization this is",
  }),
  experimentalFeaturesEnabled: z.boolean().optional(),
  timeZone: z.string().min(1, "Please choose a time zone"),
});

type FormInputs = z.infer<typeof formSchema>;

const OrganizationSettingsIndexPageInner = ({
  query: [{ data }],
}: PropTypes) => {
  const organization = data?.organizationBySlug!;
  const { name, slug, isPublic, organizationType, timeZone } = organization;
  const zones = useMemo(() => timeZoneOptions(timeZone), [timeZone]);
  const [, navigate] = useLocation();

  const [, updateOrganization] = useUpdateOrganizationMutation();
  const [error, setError] = useState<Error | null>(null);

  const form = useForm<FormInputs>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      slug,
      name,
      isPublic: isPublic ?? false,
      organizationType: organizationType ?? OrganizationType.Venue,
      experimentalFeaturesEnabled: organization.experimentalFeaturesEnabled ?? false,
      timeZone,
    },
  });

  const onSubmit = useCallback(
    async (values: FormInputs) => {
      try {
        setError(null);
        const data = await updateOrganization({
          input: {
            id: organization.id,
            patch: {
              slug: values.slug,
              name: values.name,
              isPublic: values.isPublic,
              organizationType: values.organizationType,
              experimentalFeaturesEnabled: values.experimentalFeaturesEnabled,
              timeZone: values.timeZone,
            },
          },
        });
        toast.success("Organization updated");
        const newSlug = data?.updateOrganization?.organization?.slug;
        if (newSlug && newSlug !== organization.slug) {
          navigate(`/o/${newSlug}/settings`);
        }
      } catch (e: any) {
        setError(e);
      }
    },
    [navigate, organization.id, organization.slug, updateOrganization],
  );

  const userHaveAccess =
    organization.currentUserIsBillingContact || organization.currentUserIsOwner;

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="stack-col items-start gap-4"
      >
        <h1 className="text-2xl font-bold">General Settings</h1>
        <div className="stack-col items-start w-full max-w-xl gap-6">
          {!userHaveAccess && (
            <Alert variant="warning" title="No access" className="mb-4">
              You must be an owner or the billing contact to edit these settings
            </Alert>
          )}

          <InputControl
            control={form.control}
            name="name"
            label="Name"
            disabled={!userHaveAccess}
            className="w-full"
          />

          <InputControl
            control={form.control}
            name="slug"
            label="Slug"
            disabled={!userHaveAccess}
            className="w-full"
          />

          <OptionControl<OrganizationType>
            control={form.control}
            name="organizationType"
            label="Organization type"
            description="This helps us tailor TheOpenPresenter to how you'll use it."
            options={organizationTypeOptions}
            disabled={!userHaveAccess}
            className="w-full"
          />

          <SelectControl
            control={form.control}
            name="timeZone"
            label="Time zone"
            description="Let's us schedule things properly at the right time."
            options={zones}
            aria-label="Time zone"
            isDisabled={!userHaveAccess}
          />

          <CheckboxControl
            control={form.control}
            name="isPublic"
            label="Make organization public"
            description="When enabled, other people can search for this organization and request to join it. Leave it off to keep the organization invite-only."
            disabled={!userHaveAccess}
          />

          <CheckboxControl
            control={form.control}
            name="experimentalFeaturesEnabled"
            label="Enable experimental features"
            description="Turn this on to access beta features before they are widely released."
            disabled={!userHaveAccess}
          />
          
          {error ? (
            <Alert variant="destructive" title="Error updating organization">
              {extractError(error).message}
            </Alert>
          ) : null}

          <Button
            type="submit"
            variant="success"
            disabled={!userHaveAccess}
            isLoading={form.formState.isSubmitting}
          >
            Update organization
          </Button>
        </div>
      </form>
    </Form>
  );
};

export default OrganizationSettingsIndexPage;
