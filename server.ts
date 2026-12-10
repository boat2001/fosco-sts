/**
 * STS Management System
 * Local Development Server Entry
 *
 * This file wires the shared Express API app (src/server/app.ts) with the
 * Vite dev middleware (development) or static file serving (production build).
 * Production serves the built SPA and API from this single Node process.
 *
 * Supabase credentials are loaded from environment variables (see .env).
 */

import 'dotenv/config';

import express, { Request, Response } from 'express';
import path from 'path';
import { app } from './src/server/app';
import { finalizeClosedAttendanceSessions } from './src/server/attendanceFinalizer';

function startAttendanceFinalizer() {
  let running = false;

  const finalizeClosedSessions = async () => {
    if (running) return;
    running = true;
    try {
      await finalizeClosedAttendanceSessions();
    } catch (error) {
      console.error('Attendance finalization sweep failed:', error);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => void finalizeClosedSessions(), 60_000);
  timer.unref();
  void finalizeClosedSessions();
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  if (process.env.NODE_ENV === 'production') startAttendanceFinalizer();

  // --- VITE MIDDLEWARE ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`STS Out Programme Backend & Vite Server running on http://localhost:${PORT}`);
  });
}

startServer();

