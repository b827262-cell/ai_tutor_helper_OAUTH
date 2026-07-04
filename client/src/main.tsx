import { trpc } from "@/lib/trpc";
import { UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import { getLoginUrl } from "./const";
import "./index.css";
import "pdfjs-dist/web/pdf_viewer.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnMount: false,
      // HTML 回應（server 重啟中）或網路錯誤時自動重試，最多 3 次
      retry: (failureCount, error) => {
        if (failureCount >= 3) return false;
        // 如果是 HTML 回應（server 重啟中），自動重試
        const msg = (error as Error)?.message ?? '';
        if (msg.includes("Unexpected token '<'") || msg.includes('not valid JSON')) return true;
        // UNAUTHORIZED 不重試（會被重導向到登入頁）
        if (msg.includes('10001') || msg.includes('UNAUTHORIZED')) return false;
        return failureCount < 1;
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
    },
    mutations: {
      retry: 0,
    },
  },
});

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  window.location.href = getLoginUrl();
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Mutation Error]", error);
  }
});

const trpcClient = trpc.createClient({
  links: [
    httpLink({
      url: "/api/trpc",
      transformer: superjson,
      async fetch(input, init) {
        const response = await globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
        const contentType = response.headers.get("content-type") ?? "";
        if (contentType.includes("text/html")) {
          return new Response(JSON.stringify({
            error: {
              message: "API returned HTML instead of JSON. The dev server may still be compiling or the API route is unavailable.",
              code: -32603,
              data: {
                code: "INTERNAL_SERVER_ERROR",
                httpStatus: response.status || 502,
              },
            },
          }), {
            status: response.status || 502,
            headers: { "content-type": "application/json" },
          });
        }
        return response;
      },
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);
