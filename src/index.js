const express = require('express');
const { getDefaultInstance } = require('./database/Database');
const { registerRoutes } = require('./routes');
const { errorHandler } = require('./middleware/errorHandler');

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    console.log('Initializing database...');
    const dbManager = await getDefaultInstance();
    console.log('Database ready.');

    const app = express();
    app.use(express.json());

    // simple request logger
    app.use((req, res, next) => {
      console.log(`${new Date().toISOString()} | ${req.method} ${req.url}`);
      next();
    });

    registerRoutes(app, dbManager);
    app.use(errorHandler);

    app.listen(PORT, () => {
      console.log(`\nServer running at http://localhost:${PORT}`);
      console.log(`API base: http://localhost:${PORT}/api\n`);
    });

    return app;
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
}

startServer();

module.exports = { startServer };
