import { defineConfig } from "vitest/config";

// Лише чисті функції та рендер у рядок: середовище node, без jsdom і React Testing Library (епік 6, §6.9).
// Конфіг окремий від vite.config.ts і не бере з нього плагінів, alias чи проксі: якщо вони знадобляться тестам, їх треба додати тут.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
