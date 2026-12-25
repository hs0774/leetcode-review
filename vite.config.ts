import { defineConfig } from "vitest/config";
export default defineConfig({
  base: "./",
  build: {
    target: "chrome120",
    rolldownOptions: {
      input: ["popup.html", "dashboard.html", "src/review-worker.ts"],
      output: {
        entryFileNames: chunk => chunk.name === "review-worker"
          ? "review-worker.js" : "assets/[name]-[hash].js",
        // Outer workspaces may lint the built vendor code as source.
        postBanner: (chunk) =>
          chunk.isEntry
            ? ""
            : "/* eslint-disable */ /* Generated bundle. See THIRD-PARTY.txt. */",
      },
    },
  },
  test: { include: ["checks/*.check.ts"], environment: "node" },
});
