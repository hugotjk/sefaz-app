/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ["node-forge", "@prisma/client", "pdfmake", "exceljs", "pdf-parse", "better-sqlite3"],
  },
};

module.exports = nextConfig;
