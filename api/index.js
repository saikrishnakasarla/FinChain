const { app, ensureInitialized } = require("../backend/server");

module.exports = async (req, res) => {
  await ensureInitialized();
  return app(req, res);
};
