/** @type {import('next').NextConfig} */
const nextConfig = {
  // O build no Render (512 MB) estourava a memória na etapa "Linting and checking validity of types",
  // deixando o deploy sem a pasta .next. Tipos e lint são conferidos antes de subir (tsc), não no build.
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  productionBrowserSourceMaps: false,
  experimental: {
    instrumentationHook: true,
    webpackMemoryOptimizations: true,
    serverComponentsExternalPackages: ["node-forge", "@prisma/client", "pdfmake", "exceljs", "pdf-parse", "sql.js"],
  },
};

module.exports = nextConfig;
