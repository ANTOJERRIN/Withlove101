const path = require("path");
module.exports = {
  webpack: { alias: { "@": path.resolve(__dirname, "src") } },
  devServer: config => {
    config.client = { ...config.client, overlay: { errors: true, warnings: false } };
    return config;
  }
};
