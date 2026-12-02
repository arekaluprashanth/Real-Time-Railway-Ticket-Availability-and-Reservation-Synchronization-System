import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "bcryptjs", "@electric-sql/pglite"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
