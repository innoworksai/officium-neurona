import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": resolve(__dirname, "."), "server-only": resolve(__dirname, "lib/test/server-only-stub.ts") },
  },
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts"],
  },
});
