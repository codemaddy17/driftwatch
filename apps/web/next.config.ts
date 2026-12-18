import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // Stop `next dev` from writing AGENTS.md into the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
