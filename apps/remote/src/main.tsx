import "@repo/base-plugin/client/css";
import "@repo/layout/editor/css";
import { preloader } from "@repo/lib";
import "@repo/media-picker/client/css";
import "@repo/layout/looks/css";
import { captureException } from "@repo/observability/initAnalytics";
import { ErrorAlert } from "@repo/ui";
import "@repo/ui/css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@uppy/core/css/style.min.css";
import "@uppy/dashboard/css/style.min.css";
import React from "react";
import ReactDOM from "react-dom/client";
import { ErrorBoundary } from "react-error-boundary";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { Provider } from "urql";
import { Router } from "wouter";

import App from "./App";
import "./index.css";
import { trpc, trpcClient } from "./trpc";
import { urqlClient } from "./urql";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

preloader.initPreloader();

if (navigator.userAgent.includes("TheOpenPresenterMobile")) {
  document.documentElement.classList.add("rt--in-mobile-app");
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary FallbackComponent={ErrorAlert} onError={captureException}>
      <Router base="/app">
        <trpc.Provider client={trpcClient} queryClient={queryClient}>
          <Provider value={urqlClient}>
            <QueryClientProvider client={queryClient}>
              <>
                <App />
                <ToastContainer />
              </>
            </QueryClientProvider>
          </Provider>
        </trpc.Provider>
      </Router>
    </ErrorBoundary>
  </React.StrictMode>,
);
