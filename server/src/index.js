const express = require('express');
const session = require('express-session');
const cors = require('cors');
const path = require('path');

// Import database (auto-creates tables on first require)
const db = require('./db');

// Session store backed by better-sqlite3
const SqliteStore = require('better-sqlite3-session-store')(session);

const authRoutes = require('./routes/auth');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(express.json());

app.use(cors({
  origin: 'http://localhost:5173',
  credentials: true,
}));

app.use(session({
  store: new SqliteStore({
    client: db,
    expired: {
      clear: true,
      intervalMs: 900000, // 15 minutes
    },
  }),
  secret: process.env.SESSION_SECRET || 'chess-app-dev-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false, // Set to true in production with HTTPS
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    sameSite: 'lax',
  },
}));

// Routes
app.use('/api/auth', authRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Start server
app.listen(PORT, () => {
  console.log(`Chess server running on http://localhost:${PORT}`);
});

module.exports = app;

