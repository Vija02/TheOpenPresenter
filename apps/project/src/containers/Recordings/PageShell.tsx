import { isMobileApp } from "@repo/lib";
import { Skeleton } from "@repo/ui";
import { type ReactNode, useEffect } from "react";
import { MdArrowBack } from "react-icons/md";
import { Link, useParams } from "wouter";

const postToApp = (type: string) =>
  (
    window as Window & {
      ReactNativeWebView?: { postMessage(message: string): void };
    }
  ).ReactNativeWebView?.postMessage(JSON.stringify({ type }));

const useHeaderReady = () =>
  useEffect(() => {
    if (isMobileApp()) postToApp("top-header-ready");
  }, []);

const BAR = "flex h-12 shrink-0 items-center gap-3 border-b border-stroke px-3";
const BACK = "flex shrink-0 text-secondary";

export const AppPage = ({
  back,
  children,
}: {
  back?: string;
  children: ReactNode;
}) => {
  useHeaderReady();
  const arrow = <MdArrowBack className="size-5" />;
  return (
    <>
      <header className={`${BAR} sticky top-0 z-10 bg-white`}>
        {back ? (
          <Link href={back} aria-label="Back" className={BACK}>
            {arrow}
          </Link>
        ) : (
          <button
            type="button"
            aria-label="Back"
            className={`${BACK} cursor-pointer`}
            onClick={() => postToApp("top-close")}
          >
            {arrow}
          </button>
        )}
        <h1 className="font-medium">Recordings</h1>
      </header>
      <div className="p-5">{children}</div>
    </>
  );
};

export const ListLoading = () =>
  isMobileApp() ? (
    <AppPage>
      <Skeleton className="h-40" />
    </AppPage>
  ) : (
    <Skeleton className="h-40" />
  );

/** Laid out like the player, so nothing moves once it's there */
export const RecordingLoading = () => {
  useHeaderReady();
  const { slug } = useParams();
  return (
    <div className="fixed inset-0 bg-white" aria-busy>
      <header className={BAR}>
        <Link
          href={`/o/${slug}/recordings`}
          aria-label="All recordings"
          className={BACK}
        >
          <MdArrowBack className="size-5" />
        </Link>
        <Skeleton className="h-4 w-40" />
      </header>
      <div className="hidden aspect-video max-h-[40dvh] w-full bg-black portrait:max-lg:block" />
    </div>
  );
};
