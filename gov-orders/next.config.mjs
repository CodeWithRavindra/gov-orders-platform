/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: [
      'pdfjs-dist',
      '@napi-rs/canvas',
      'tesseract.js',
      '@tesseract.js-data/eng',
      'mammoth',
      'jszip',
    ],
  },
};

export default nextConfig;
