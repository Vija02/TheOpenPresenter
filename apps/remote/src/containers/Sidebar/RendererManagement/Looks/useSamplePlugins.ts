import { Scene } from "@repo/base-plugin";
import { SamplePlugin, useLooksContext, useSamples } from "@repo/layout/looks";
import { useData } from "@repo/shared";
import { sortBy } from "lodash-es";
import { useLocation } from "wouter";

/** The scene being viewed's plugin first */
export const useSamplePlugins = (): SamplePlugin[] => {
  const { samplePlugins } = useLooksContext();
  const data = useData();
  const [location] = useLocation();
  const scene = data.data[location.slice(1)] as Scene | undefined;
  const viewed =
    scene?.type === "scene"
      ? sortBy(Object.values(scene.children ?? {}), (child) => child.order)
          .map((child) => child.plugin)
          .find((name) => samplePlugins.includes(name))
      : undefined;
  return useSamples(viewed);
};
