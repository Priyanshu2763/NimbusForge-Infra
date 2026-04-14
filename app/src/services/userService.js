/**
 * User domain logic and data access.
 * In a real app this layer would talk to a database or external APIs.
 */

function getAllUsers() {
  return [
    { id: 1, name: "Alice" },
    { id: 2, name: "Bob" },
    { id: 3, name: "Carol" },
  ];
}

module.exports = {
  getAllUsers,
};
