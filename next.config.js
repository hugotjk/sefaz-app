/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: ["node-forge", "@prisma/client", "pdfmake", "exceljs", "pdf-parse", "sql.js"],
  },
};

module.exports = nextConfig;
