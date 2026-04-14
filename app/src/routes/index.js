/**
 * Root API router: top-level paths and nested route modules.
 */

const path = require("path");
const express = require("express");
const userRoutes = require("./userRoutes");
const productRoutes = require("./productRoutes");

const router = express.Router();

const publicDir = path.join(__dirname, "..", "..", "public");

/** GET /error — HTML error / 404-style page */
router.get("/error", (req, res) => {
  res.sendFile(path.join(publicDir, "error.html"));
});

/** GET / — This or That (static app from public/thisorthat.html) */
router.get("/", (req, res) => {
  res.sendFile(path.join(publicDir, "thisorthat.html"));
});

/** GET /health — liveness for probes and uptime checks */
router.get("/health", (req, res) => {
  res.status(200).json({ status: "OK" });
});

router.use("/users", userRoutes);
router.use("/products", productRoutes);

module.exports = router;
