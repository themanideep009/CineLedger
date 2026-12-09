const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const theatreRoutes = require('./routes/theatreRoutes');
const movieRoutes = require('./routes/movieRoutes');
const showRoutes = require('./routes/showRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const ticketRoutes = require('./routes/ticketRoutes');
const collectionRoutes = require('./routes/collectionRoutes');
const adminRoutes = require('./routes/adminRoutes');
const aiChatRoutes = require('./routes/aiChatRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const { startAggregationJob } = require('./jobs/aggregationJob');

const { execSync } = require('child_process');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/theatres', theatreRoutes);
app.use('/api/movies', movieRoutes);
app.use('/api/shows', showRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/collections', collectionRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/ai-chat', aiChatRoutes);
app.use('/api/payments', paymentRoutes);

// Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    platform: 'CineLedger Box-Office & Ticketing Verification Engine',
    version: '1.0.0-production',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Centralized Error Handling Middleware
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/cineledger';

// Automatically reclaim stale orphan node processes holding the port on Windows
function tryFreeStalePort(port) {
  try {
    if (process.platform === 'win32') {
      const stdout = execSync(`netstat -ano | findstr :${port}`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      const lines = stdout.trim().split('\n');
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        const pid = parseInt(parts[parts.length - 1], 10);
        if (pid && !isNaN(pid) && pid !== process.pid) {
          try {
            execSync(`taskkill /F /PID ${pid}`, { stdio: 'ignore' });
            console.log(`[CineLedger] Reclaimed stale process (PID ${pid}) holding port ${port}`);
          } catch {
            try {
              process.kill(pid);
            } catch {}
          }
        }
      }
    } else {
      execSync(`fuser -k ${port}/tcp`, { stdio: 'ignore' });
    }
  } catch {}
}

function startListening(retryCount = 0) {
  const server = app.listen(PORT, () => {
    console.log(`[CineLedger Backend Server] Running on http://localhost:${PORT}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      if (retryCount < 4) {
        console.warn(`[CineLedger] Port ${PORT} busy (attempt ${retryCount + 1}/4). Reclaiming and retrying in 1s...`);
        tryFreeStalePort(PORT);
        setTimeout(() => {
          try {
            server.close();
          } catch {}
          startListening(retryCount + 1);
        }, 1000);
        return;
      }
      console.error(
        `[CineLedger Server Error] Port ${PORT} is still in use after retries. Free port ${PORT} or configure a different PORT in .env`
      );
    } else {
      console.error('[CineLedger Server Error]:', err);
    }
    process.exit(1);
  });
}

if (require.main === module) {
  mongoose
    .connect(MONGODB_URI)
    .then(() => {
      console.log(`[Database] Connected to MongoDB at ${MONGODB_URI}`);
      // Start scheduled box office aggregation cron job
      startAggregationJob();

      // Start server with port-busy self-healing and auto-retry
      startListening();
    })
    .catch((err) => {
      console.error('[Database Connection Error]:', err);
      process.exit(1);
    });
}

module.exports = { app, startListening };

