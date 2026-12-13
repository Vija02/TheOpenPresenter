import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import CreateProjectSheet from "../components/CreateProjectSheet";
import { Button, Notice } from "../components/ui";
import { setAnalyticsOrganization } from "../lib/analytics";
import { fetchCurrentUser, openWebsiteSignedIn } from "../lib/auth";
import {
  ALL_CATEGORIES,
  LastProject,
  Project,
  UNCATEGORIZED,
  fetchProjects,
  formatTime,
  getCategoryFilter,
  getLastOrgSlug,
  getLastProject,
  groupProjects,
  projectDate,
  projectTitle,
  relativeDay,
  setCategoryFilter,
  setLastOrgSlug,
} from "../lib/projects";
import { getServerUrl } from "../lib/server";
import { clearSession } from "../lib/session";
import { colors, radius } from "../lib/theme";

const CONTINUE_FOR_MS = 12 * 60 * 60 * 1000;

export default function Projects() {
  const insets = useSafeAreaInsets();
  const server = getServerUrl();

  const userQuery = useQuery({
    queryKey: ["currentUser", server],
    queryFn: fetchCurrentUser,
  });
  const user = userQuery.data;
  const orgs = useMemo(
    () =>
      (user?.organizationMemberships.nodes ?? [])
        .map((m) => m.organization)
        .filter((o): o is NonNullable<typeof o> => !!o),
    [user],
  );

  useEffect(() => {
    if (userQuery.isSuccess && userQuery.data === null) {
      clearSession(server).finally(() => router.replace("/login"));
    }
  }, [userQuery.isSuccess, userQuery.data, server]);

  const [orgSlug, setOrgSlug] = useState<string | null>(null);
  useEffect(() => {
    if (!orgs.length) return;
    getLastOrgSlug().then((last) => {
      setOrgSlug((current) => {
        if (current && orgs.some((o) => o.slug === current)) return current;
        return orgs.find((o) => o.slug === last)?.slug ?? orgs[0].slug;
      });
    });
  }, [orgs]);
  const org = orgs.find((o) => o.slug === orgSlug) ?? null;
  useEffect(() => {
    setAnalyticsOrganization(org);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org?.id]);

  const projectsQuery = useQuery({
    queryKey: ["projects", server, orgSlug],
    queryFn: () => fetchProjects(orgSlug!),
    enabled: !!orgSlug,
  });

  const [lastProject, setLastProjectState] = useState<LastProject | null>(null);
  useFocusEffect(
    useCallback(() => {
      getLastProject().then(setLastProjectState);
      if (orgSlug) projectsQuery.refetch();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orgSlug]),
  );

  const [orgPickerOpen, setOrgPickerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const [storedFilter, setStoredFilter] = useState<{
    orgSlug: string;
    value: string;
  } | null>(null);
  useEffect(() => {
    if (!orgSlug) return;
    getCategoryFilter(orgSlug).then((value) =>
      setStoredFilter({ orgSlug, value: value ?? ALL_CATEGORIES }),
    );
  }, [orgSlug]);

  const categories = useMemo(
    () => projectsQuery.data?.categories.nodes ?? [],
    [projectsQuery.data],
  );
  const allProjects = useMemo(
    () => projectsQuery.data?.projects.nodes ?? [],
    [projectsQuery.data],
  );
  const hasUncategorized = allProjects.some((p) => !p.category);
  const filterOptions = useMemo(() => {
    if (!categories.length) return [];
    const uncategorizedLabel = categories.some(
      (c) => c.name.toLowerCase() === "other",
    )
      ? "Uncategorized"
      : "Other";
    return [
      { id: ALL_CATEGORIES, name: "All" },
      ...categories
        // Hidden ones still show while selected
        .filter(
          (c) =>
            c.showInFilter ||
            (storedFilter?.orgSlug === orgSlug && c.id === storedFilter.value),
        )
        .map((c) => ({ id: c.id, name: c.name })),
      ...(hasUncategorized
        ? [{ id: UNCATEGORIZED, name: uncategorizedLabel }]
        : []),
    ];
  }, [categories, hasUncategorized, storedFilter, orgSlug]);

  // A remembered category that's since been deleted falls back to All
  const filter =
    storedFilter?.orgSlug === orgSlug &&
    filterOptions.some((o) => o.id === storedFilter.value)
      ? storedFilter.value
      : ALL_CATEGORIES;

  const selectFilter = (value: string) => {
    if (!orgSlug) return;
    setStoredFilter({ orgSlug, value });
    setCategoryFilter(orgSlug, value);
  };

  const filteredProjects = useMemo(
    () =>
      filter === ALL_CATEGORIES
        ? allProjects
        : allProjects.filter((p) =>
            filter === UNCATEGORIZED ? !p.category : p.category?.id === filter,
          ),
    [allProjects, filter],
  );
  const sections = useMemo(
    () => groupProjects(filteredProjects),
    [filteredProjects],
  );

  const continueProject = useMemo(() => {
    if (!lastProject || lastProject.orgSlug !== orgSlug) return undefined;
    if (Date.now() - lastProject.openedAt > CONTINUE_FOR_MS) return undefined;
    // Already first under "Coming up"
    if (
      sections[0]?.title === "Coming up" &&
      sections[0].data[0]?.slug === lastProject.projectSlug
    ) {
      return undefined;
    }
    return filteredProjects.find((p) => p.slug === lastProject.projectSlug);
  }, [lastProject, orgSlug, sections, filteredProjects]);

  const openProject = (p: Project) => {
    router.push({
      pathname: "/remote/[org]/[project]",
      params: { org: orgSlug!, project: p.slug, title: projectTitle(p) },
    });
  };

  const selectOrg = (slug: string) => {
    setOrgPickerOpen(false);
    setOrgSlug(slug);
    setLastOrgSlug(slug);
  };

  const refreshing = projectsQuery.isRefetching || userQuery.isRefetching;
  const onRefresh = () => {
    userQuery.refetch();
    projectsQuery.refetch();
  };

  const error = userQuery.error ?? projectsQuery.error;
  const loading = userQuery.isLoading || (!!orgSlug && projectsQuery.isLoading);

  return (
    <View style={{ flex: 1, backgroundColor: colors.surfaceAlt }}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable
          style={styles.orgButton}
          onPress={() => orgs.length > 1 && setOrgPickerOpen(true)}
          disabled={orgs.length <= 1}
          accessibilityRole="button"
          accessibilityLabel="Switch organization"
        >
          <Text style={styles.orgName} numberOfLines={1}>
            {org?.name ?? "Projects"}
          </Text>
          {orgs.length > 1 ? (
            <Ionicons name="chevron-down" size={18} color={colors.white} />
          ) : null}
        </Pressable>
        <Pressable
          onPress={() => router.push("/settings")}
          hitSlop={12}
          accessibilityLabel="Settings"
          style={styles.iconButton}
        >
          <Ionicons name="settings-outline" size={22} color={colors.white} />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.text} />
        </View>
      ) : error && !projectsQuery.data ? (
        <View style={[styles.center, { padding: 24, gap: 16 }]}>
          <Notice>{(error as Error).message ?? "Something went wrong."}</Notice>
          <Button title="Try again" variant="dark" onPress={onRefresh} />
        </View>
      ) : user && orgs.length === 0 ? (
        <View style={[styles.center, { padding: 24, gap: 16 }]}>
          <Text style={styles.emptyTitle}>No organization yet</Text>
          <Text style={styles.emptyText}>
            Finish setting up on the website, then come back here.
          </Text>
          <Button
            title="Open website"
            variant="dark"
            onPress={() => openWebsiteSignedIn("/o").then(onRefresh)}
          />
          <Button title="Refresh" variant="outline" onPress={onRefresh} />
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(p) => p.id}
          stickySectionHeadersEnabled={false}
          // Room to scroll the last row clear of the + button
          contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          ListHeaderComponent={
            <View style={styles.listHeader}>
              {filterOptions.length > 1 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  // Let the pills scroll edge to edge
                  style={styles.filterScroll}
                  contentContainerStyle={styles.filters}
                  accessibilityRole="radiogroup"
                >
                  {filterOptions.map((o) => (
                    <FilterPill
                      key={o.id}
                      label={o.name}
                      selected={filter === o.id}
                      onPress={() => selectFilter(o.id)}
                    />
                  ))}
                </ScrollView>
              ) : null}
              {continueProject ? (
                <Pressable
                  onPress={() => openProject(continueProject)}
                  style={({ pressed }) => [
                    styles.continueCard,
                    pressed && { opacity: 0.85 },
                  ]}
                  accessibilityRole="button"
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.continueLabel}>Continue</Text>
                    <Text style={styles.continueTitle} numberOfLines={1}>
                      {projectTitle(continueProject)}
                    </Text>
                  </View>
                  <Ionicons name="play" size={22} color={colors.white} />
                </Pressable>
              ) : null}
            </View>
          }
          renderSectionHeader={({ section }) => (
            <Text style={styles.sectionTitle}>{section.title}</Text>
          )}
          renderItem={({ item, index, section }) => (
            <ProjectRow
              project={item}
              onPress={() => openProject(item)}
              first={index === 0}
              last={index === section.data.length - 1}
            />
          )}
          ListEmptyComponent={
            <View style={{ padding: 24, gap: 12, alignItems: "center" }}>
              <Text style={styles.emptyTitle}>
                {filter !== ALL_CATEGORIES
                  ? "No projects in this category"
                  : "No projects yet"}
              </Text>
              <Text style={styles.emptyText}>Tap + to create one.</Text>
            </View>
          }
        />
      )}

      {projectsQuery.data ? (
        <>
          <Pressable
            onPress={() => setCreateOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="New project"
            style={({ pressed }) => [
              styles.fab,
              { bottom: insets.bottom + 20 },
              pressed && { backgroundColor: colors.successPressed },
            ]}
          >
            <Ionicons name="add" size={30} color={colors.white} />
          </Pressable>
          <CreateProjectSheet
            visible={createOpen}
            onClose={() => setCreateOpen(false)}
            organizationId={projectsQuery.data.id}
            categories={categories}
            initialCategoryId={
              filter === ALL_CATEGORIES
                ? undefined
                : filter === UNCATEGORIZED
                  ? null
                  : filter
            }
            onCreated={({ slug, title }) => {
              setCreateOpen(false);
              projectsQuery.refetch();
              router.push({
                pathname: "/remote/[org]/[project]",
                params: { org: orgSlug!, project: slug, title },
              });
            }}
          />
        </>
      ) : null}

      <Modal
        visible={orgPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOrgPickerOpen(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setOrgPickerOpen(false)}
        >
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
            <Text style={styles.sheetTitle}>Organizations</Text>
            {orgs.map((o) => (
              <Pressable
                key={o.id}
                onPress={() => selectOrg(o.slug)}
                style={({ pressed }) => [
                  styles.sheetRow,
                  pressed && { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={styles.sheetRowText} numberOfLines={1}>
                  {o.name}
                </Text>
                {o.slug === orgSlug ? (
                  <Ionicons name="checkmark" size={20} color={colors.success} />
                ) : null}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function FilterPill({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.pill,
        selected && styles.pillSelected,
        pressed && !selected && { backgroundColor: colors.surfaceAlt },
      ]}
    >
      <Text style={[styles.pillText, selected && styles.pillTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

function ProjectRow({
  project,
  onPress,
  first,
  last,
}: {
  project: Project;
  onPress: () => void;
  first: boolean;
  last: boolean;
}) {
  const when = project.targetDate
    ? [
        relativeDay(projectDate(project.targetDate)),
        project.targetTime && formatTime(project.targetTime),
      ]
        .filter(Boolean)
        .join(" · ")
    : null;
  const meta = [project.category?.name, when].filter(Boolean).join(" · ");

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        first && styles.rowFirst,
        last && styles.rowLast,
        !last && styles.rowDivider,
        pressed && { backgroundColor: colors.surfaceAlt },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {projectTitle(project)}
        </Text>
        {meta ? (
          <Text style={styles.rowMeta} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.black,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 12,
  },
  orgButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
  },
  orgName: {
    color: colors.white,
    fontSize: 20,
    fontWeight: "700",
    flexShrink: 1,
  },
  iconButton: { padding: 6 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  listHeader: { padding: 16, paddingBottom: 4, gap: 12 },
  filterScroll: { marginHorizontal: -16 },
  filters: { gap: 8, paddingHorizontal: 16 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.stroke,
    backgroundColor: colors.white,
  },
  pillSelected: { backgroundColor: colors.fill, borderColor: colors.fill },
  pillText: { fontSize: 15, color: colors.text },
  pillTextSelected: { color: colors.white, fontWeight: "600" },
  continueCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.success,
    borderRadius: radius.lg,
    padding: 16,
  },
  continueLabel: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 13,
    fontWeight: "600",
  },
  continueTitle: { color: colors.white, fontSize: 18, fontWeight: "700" },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.white,
    marginHorizontal: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 60,
  },
  rowFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  rowLast: {
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.stroke,
  },
  rowTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
  rowMeta: { fontSize: 13, color: colors.textMuted },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
  },
  emptyText: { fontSize: 15, color: colors.textMuted, textAlign: "center" },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 16,
    paddingHorizontal: 8,
  },
  sheetTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textMuted,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderRadius: radius.md,
  },
  sheetRowText: { fontSize: 17, color: colors.text, flexShrink: 1 },
  fab: {
    position: "absolute",
    right: 20,
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.success,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
    shadowColor: colors.black,
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
});
