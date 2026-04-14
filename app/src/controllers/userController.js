/**
 * HTTP layer for user resources: maps requests/responses, delegates to services.
 */

const userService = require("../services/userService");

/**
 * GET /users — list sample users.
 */
function getUsers(req, res, next) {
  try {
    const users = userService.getAllUsers();
    return res.status(200).json({
      success: true,
      data: users,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getUsers,
};
