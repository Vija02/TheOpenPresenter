import {
  type NdiOutput,
  listNdiOutputs,
  watchNdiOutputs,
} from "@repo/desktop-bridge";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

const QUERY_KEY = ["ndiOutputs"];
const NONE: NdiOutput[] = [];

/** Outputs this Studio sends over NDI */
export const useNdiOutputs = () => {
  const queryClient = useQueryClient();

  useEffect(
    () =>
      watchNdiOutputs((outputs) => {
        queryClient.setQueryData(QUERY_KEY, outputs);
      }),
    [queryClient],
  );

  const { data } = useQuery({ queryKey: QUERY_KEY, queryFn: listNdiOutputs });
  return data ?? NONE;
};
