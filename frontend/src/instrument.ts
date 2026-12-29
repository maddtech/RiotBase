import React from "react";
import * as Sentry from "@sentry/react";
import {
  createRoutesFromChildren,
  matchRoutes,
  Routes,
  useLocation,
  useNavigationType,
} from "react-router-dom";

const dsn = (import.meta.env.VITE_SENTRY_DSN || "").trim();

if (dsn) {
  const environment =
    (import.meta.env.VITE_SENTRY_ENVIRONMENT || "").trim() ||
    (import.meta.env.DEV ? "development" : "production");
  const release =
    (import.meta.env.VITE_SENTRY_RELEASE || "").trim() || "riotbase@1.3.0";

  const parsedTracesRate = Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE);
  const tracesSampleRate = Number.isFinite(parsedTracesRate) &&
    import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE !== undefined &&
    import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE !== ""
    ? parsedTracesRate
    : import.meta.env.DEV
      ? 1.0
      : 0.1;

  Sentry.init({
    dsn,
    environment,
    release,
    integrations: [
      Sentry.reactRouterV7BrowserTracingIntegration({
        useEffect: React.useEffect,
        useLocation,
        useNavigationType,
        createRoutesFromChildren,
        matchRoutes,
      }),
      Sentry.replayIntegration(),
      Sentry.feedbackIntegration({
        colorScheme: "dark",
        triggerLabel: "Report a Bug",
        formTitle: "Report a Bug",
        submitButtonLabel: "Send Report",
        useSentryUser: {
          name: "username",
          email: "email",
        },
        themeDark: {
          background: "#18181b",
          backgroundHover: "#27272a",
          foreground: "#f4f4f5",
          accentBackground: "#f59e0b",
          accentForeground: "#09090b",
          outline: "1px solid #3f3f46",
        },
      }),
    ],
    tracesSampleRate,
    tracePropagationTargets: [/^\//, /^\/api\//],
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
  });
}

export const SentryRoutes = Sentry.withSentryReactRouterV7Routing(Routes);
