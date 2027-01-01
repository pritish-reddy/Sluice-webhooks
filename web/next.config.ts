import type { NextConfig } from "next";

import { validateDeployment } from "./src/lib/site";

validateDeployment(process.env);

const nextConfig: NextConfig = {
  logging: false,
  env: { NEXT_PUBLIC_CLERK_KEYLESS_DISABLED: "true" },
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
