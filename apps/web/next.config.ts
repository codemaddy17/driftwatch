import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // The workspace packages ship TypeScript source; the database drivers stay plain Node modules.
  transpilePackages: ["@driftwatch/auth", "@driftwatch/db", "@driftwatch/watch"],
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // Stop `next dev` from writing AGENTS.md into the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
