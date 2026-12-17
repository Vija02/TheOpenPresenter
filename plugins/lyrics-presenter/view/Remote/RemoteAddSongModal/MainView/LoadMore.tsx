import { Button } from "@repo/ui";

// Pages can overlap when something is added or moved between loads
export const uniqueById = <T extends { id: string | number }>(items: T[]) => [
  ...new Map(items.map((item) => [item.id, item])).values(),
];

export type PagedQuery = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: () => unknown;
};

export const LoadMore = ({
  query,
  testId,
}: {
  query: PagedQuery;
  testId: string;
}) => {
  if (!query.hasNextPage) return null;

  return (
    <div className="stack-col items-center gap-1">
      {query.isFetchNextPageError && (
        <p className="text-sm text-red-600">
          Could not load more. Please try again.
        </p>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={query.isFetchingNextPage}
        onClick={() => query.fetchNextPage()}
        data-testid={testId}
      >
        {query.isFetchingNextPage ? "Loading..." : "Load more"}
      </Button>
    </div>
  );
};
