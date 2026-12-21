import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 30000,
    hookTimeout: 120000, // first run downloads the in-memory MongoDB binary
    // Test only values. env.ts validates config on import, so these must exist before any import.
    env: {
      NODE_ENV: "test",
      MONGODB_URI: "mongodb://placeholder/overridden-in-integration-tests",
      JWT_SECRET: "test-only-secret-that-is-at-least-32-characters-long",
      ADMIN_EMAIL: "admin@test.local",
      // bcrypt hash of "Test@12345" (cost 4 to keep tests fast)
      ADMIN_PASSWORD_HASH: "$2b$04$r3hzyXk9bdggcn1/Y6koguyCetanFUxneYAsPOJsYfw1TemeIW9ZK",
      GEMINI_API_KEY: "",
      TELEGRAM_BOT_TOKEN: "",
      TELEGRAM_CHAT_ID: "",
    },
  },
});
