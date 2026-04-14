/**
 * Central configuration loaded from environment variables.
 * Load .env in server.js before requiring modules that use this file.
 */

const config = {
  /** HTTP port the server listens on */
  port: parseInt(process.env.PORT || "3000", 10),

  /** Node environment name */
  nodeEnv: process.env.NODE_ENV || "development",

  /** True when running in production */
  isProduction: process.env.NODE_ENV === "production",
};

module.exports = config;
