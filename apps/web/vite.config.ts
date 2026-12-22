import { defineConfig } from "vite-plus"

export default defineConfig({
  run: {
    tasks: {
      "build:unit": {
        command: "vp build",
        dependsOn: [{ task: "build:unit", from: "dependencies" }],
        cache: {
          input: [
            { auto: true },
            { base: "workspace", pattern: "pnpm-lock.yaml" },
            { base: "workspace", pattern: ".node-version" },
          ],
          remote: false,
          output: ["dist/**"],
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:3001" },
  },
})
