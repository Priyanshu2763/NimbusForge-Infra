/**
 * Global error handling and unknown-route (404) responses.
 * Place notFoundHandler after all routes; place errorHandler last.
 */

const config = require("../config/config");

/**
 * Operational errors: safe to expose message and chosen status code to clients.
 */
class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Catches requests that did not match any registered route.
 */
function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      message: `Route not found: ${req.method} ${req.originalUrl}`,
    },
  });
}

/**
 * Express error-handling middleware (four arguments).
 * Sends JSON; logs stack in non-production for debugging.
 * The fourth parameter (`_next`) marks this as an error middleware for Express.
 */
function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode && err.isOperational ? err.statusCode : 500;
  const message =
    statusCode === 500 && !err.isOperational
      ? "Internal Server Error"
      : err.message;

  if (!config.isProduction) {
    console.error(err);
  }

  const body = {
    success: false,
    error: { message },
  };

  if (!config.isProduction && err.stack) {
    body.error.stack = err.stack;
  }

  res.status(statusCode).json(body);
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler,
};
