import { defineConfig } from "vite-plus"

export default defineConfig({
  defaultPackage: {
    dev: "./apps/web",
    build: "./apps/web",
    preview: "./apps/web",
    pack: "./apps/server",
  },
  run: {
    cache: { scripts: false, tasks: false },

    tasks: {
      "build:workspace": { command: "vp run -r build:unit", cache: false },
      "check:workspace": { command: "vp check", cache: false, dependsOn: ["build:workspace"] },
      "test:workspace": { command: "vp test run", cache: false, dependsOn: ["build:workspace"] },
      "smoke:packages": {
        command: "node scripts/smoke-packages.mjs",
        cache: false,
        dependsOn: ["build:workspace"],
      },
      "verify:workspace": {
        command: "node scripts/smoke-production.mjs",
        cache: false,
        dependsOn: ["check:workspace", "test:workspace", "smoke:packages"],
      },

      "dev:stack": {
        command: "vp run -r --parallel watch:workspace",
        dependsOn: ["dev:prepare-libraries"],
        cache: false,
      },
      "dev:prepare-libraries": { command: "pnpm run build:packages", cache: false },
    },
  },
  lint: { options: { typeAware: true, typeCheck: true } },
  fmt: {
    semi: false,
    singleQuote: false,
    ignorePatterns: [".agents/skills/**", "AGENTS.md", "backlog/**", "**/src/generated/**"],
  },
  test: { include: ["{apps,packages}/*/tests/**/*.test.ts", "tests/**/*.test.ts"] },
})
