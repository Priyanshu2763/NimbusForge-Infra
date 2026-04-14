/**
 * Process entry: load env, create HTTP server, bind to PORT from configuration.
 */

// Load .env into process.env before other local modules read config
require("dotenv").config();

const http = require("http");
const app = require("./app");
const config = require("./config/config");

const server = http.createServer(app);

server.listen(config.port, () => {
  console.log(
    `Listening on port ${config.port} (${config.nodeEnv}) — http://localhost:${config.port}`,
  );
});

// Graceful shutdown on SIGTERM (e.g. Docker/Kubernetes)
process.on("SIGTERM", () => {
  server.close(() => {
    process.exit(0);
  });
});
