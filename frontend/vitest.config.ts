import { defineConfig } from "vitest/config";

// Лише чисті функції та рендер у рядок: середовище node, без jsdom і React Testing Library (епік 6, §6.9).
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
