import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  logging: false,
  env: { NEXT_PUBLIC_CLERK_KEYLESS_DISABLED: "true" },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
