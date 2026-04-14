/**
 * Express application factory: middleware and routes only (no listen).
 * Separating this from server.js makes testing and deployment hooks easier.
 */

const path = require("path");
const express = require("express");
const routes = require("./routes");
const { notFoundHandler, errorHandler } = require("./middlewares/errorMiddleware");

const app = express();
const publicDir = path.join(__dirname, "..", "public");

// Parse JSON bodies on incoming requests (Content-Type: application/json)
app.use(express.json());

// Static assets for HTML pages (e.g. /error → error.html uses /img1.png)
app.use(express.static(publicDir));

// API routes under /
app.use("/", routes);

// No route matched
app.use(notFoundHandler);

// Central error handler (must be last)
app.use(errorHandler);

module.exports = app;
