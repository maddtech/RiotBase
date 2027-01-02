import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { sentryVitePlugin } from "@sentry/bundler-plugins/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const authToken = env.SENTRY_AUTH_TOKEN || process.env.SENTRY_AUTH_TOKEN;

  return {
    plugins: [
      react(),
      tailwindcss(),
      // Put the Sentry Vite plugin after all other plugins.
      // Automatically generates hidden source maps, uploads them to Sentry,
      // and deletes them from dist/ when SENTRY_AUTH_TOKEN is provided.
      ...(authToken
        ? [
            sentryVitePlugin({
              org: "maddoxtech",
              project: "riotbase-frontend",
              authToken,
              release: {
                name:
                  env.VITE_SENTRY_RELEASE ||
                  process.env.VITE_SENTRY_RELEASE ||
                  "riotbase@1.3.1",
              },
            }),
          ]
        : []),
    ],
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: "http://localhost:8000",
          changeOrigin: true,
        },
      },
    },
  };
});
