/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ["node-forge", "@prisma/client", "pdfmake", "exceljs", "pdf-parse", "sql.js"],
  },
};

module.exports = nextConfig;
