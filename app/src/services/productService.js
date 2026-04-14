/**
 * Product domain logic and data access.
 * Keeps sample catalog separate from HTTP controllers.
 */

function getAllProducts() {
  return [
    { id: 101, name: "Notebook", price: 4.99 },
    { id: 102, name: "Pen set", price: 12.5 },
    { id: 103, name: "Coffee mug", price: 9.0 },
  ];
}

module.exports = {
  getAllProducts,
};
