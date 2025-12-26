/** @type {import('next').NextConfig} */
const nextConfig = {
    experimental: {
        serverActions: {
            allowedOrigins: ["localhost:3000", "localhost:3001", "localhost:30003"]
        }
    },
    reactStrictMode: true
};

module.exports = nextConfig;
