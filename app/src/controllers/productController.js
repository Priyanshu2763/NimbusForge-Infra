/**
 * HTTP layer for product resources.
 */

const productService = require("../services/productService");

/**
 * GET /products — list sample products.
 */
function getProducts(req, res, next) {
  try {
    const products = productService.getAllProducts();
    return res.status(200).json({
      success: true,
      data: products,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getProducts,
};
