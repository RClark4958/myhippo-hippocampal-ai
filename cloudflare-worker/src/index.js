import { Router } from './router';
import { handleR2Upload } from './handlers/r2-trigger';
import { processTranscriptionQueue } from './handlers/queue-processor';
import { getTranscriptionStatus, getTranscriptionResult } from './handlers/api';
import { getDashboard, getTodayStats, getRecentJobs } from './handlers/dashboard';
import { requireAuth, rateLimit, logAccess } from './middleware/auth';
import { handleChatRequest } from './handlers/chat-api';
import { handleOpenAIRequest } from './handlers/openai-api';
import TranscriptionProcessor from './services/transcription-processor';
import ChatService from './services/chat-service';
import { handleBackfill } from './scripts/backfill-catalog';
import {
  getConfiguration,
  updateConfiguration,
  addCustomTopics,
  addCustomIntents,
  addKeyterms,
  setDomain,
  configureRedaction
} from './handlers/config-api';
const CleanupHandler = require('./handlers/cleanup-handler');

export default {
  async fetch(request, env, ctx) {
    // Rate limiting
    const rateLimitResult = await rateLimit(request, env);
    if (!rateLimitResult.allowed) {
      return new Response(JSON.stringify({ 
        error: 'Too many requests',
        retryAfter: Math.ceil(rateLimitResult.retryAfter / 1000)
      }), {
        status: 429,
        headers: { 
          'Content-Type': 'application/json',
          'Retry-After': Math.ceil(rateLimitResult.retryAfter / 1000).toString()
        }
      });
    }
    
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Max-Age': '86400',
        }
      });
    }
    
    // OpenAI-compatible API endpoints (for LobeChat)
    const url = new URL(request.url);
    if (url.pathname.startsWith('/v1/')) {
      return handleOpenAIRequest(request, env);
    }
    
    const router = new Router();
    
    // Public endpoints (no auth required)
    router.get('/api/health', () => new Response('OK', { status: 200 }));
    router.get('/', () => getDashboard());
    router.get('/dashboard', () => getDashboard());
    
    // Chat API endpoints
    router.post('/api/chat/message', (request) => handleChatRequest(request, env));
    router.post('/api/chat/session', (request) => handleChatRequest(request, env));
    router.get('/api/chat/sessions', (request) => handleChatRequest(request, env));
    router.get('/api/chat/session/:sessionId', (request) => handleChatRequest(request, env));
    router.post('/api/search', (request) => handleChatRequest(request, env));
    router.get('/api/insights/daily', (request) => handleChatRequest(request, env));
    
    // Admin endpoint for backfilling catalog (temporarily public for initial setup)
    router.post('/api/admin/backfill-catalog', (request) => handleBackfill(request, env));
    
    // Configuration API endpoints
    router.get('/api/config', requireAuth((request) => getConfiguration(request, env), env));
    router.post('/api/config', requireAuth((request) => updateConfiguration(request, env), env));
    router.post('/api/config/topics', requireAuth((request) => addCustomTopics(request, env), env));
    router.post('/api/config/intents', requireAuth((request) => addCustomIntents(request, env), env));
    router.post('/api/config/keyterms', requireAuth((request) => addKeyterms(request, env), env));
    router.post('/api/config/domain', requireAuth((request) => setDomain(request, env), env));
    router.post('/api/config/redaction', requireAuth((request) => configureRedaction(request, env), env));
    
    // Protected API endpoints (require auth if API_KEY is set)
    router.get('/api/status/:jobId', requireAuth((request) => getTranscriptionStatus(request, env), env));
    router.get('/api/result/:jobId', requireAuth((request) => getTranscriptionResult(request, env), env));
    router.get('/api/stats/today', requireAuth((request) => getTodayStats(request, env), env));
    router.get('/api/jobs/recent', requireAuth((request) => getRecentJobs(request, env), env));
    
    // Cleanup and monitoring endpoints
    router.get('/api/cleanup/status', requireAuth(async (request) => {
      const cleanupHandler = new CleanupHandler(env);
      const status = await cleanupHandler.getCleanupStatus();
      return new Response(JSON.stringify(status), {
        headers: { 'Content-Type': 'application/json' }
      });
    }, env));
    
    router.post('/api/jobs/:jobId/abort', requireAuth(async (request) => {
      const jobId = request.params.jobId;
      const cleanupHandler = new CleanupHandler(env);
      const result = await cleanupHandler.manualAbortJob(jobId);
      return new Response(JSON.stringify(result), {
        status: result.success ? 200 : 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }, env));
    
    router.post('/api/cleanup/run', requireAuth(async (request) => {
      const cleanupHandler = new CleanupHandler(env);
      const result = await cleanupHandler.handleScheduled({ cron: 'manual' });
      return new Response(JSON.stringify(result), {
        headers: { 'Content-Type': 'application/json' }
      });
    }, env));
    
    // Manual trigger endpoint (protected)
    router.post('/api/transcribe', requireAuth(async (request) => {
      const { audioKey } = await request.json();
      const result = await handleR2Upload(audioKey, env, ctx);
      return new Response(JSON.stringify(result), {
        headers: { 'Content-Type': 'application/json' }
      });
    }, env));
    
    const response = await router.handle(request);
    
    // Log access
    logAccess(request, response);
    
    return response;
  },
  
  // R2 bucket event trigger
  async queue(batch, env, ctx) {
    await processTranscriptionQueue(batch, env, ctx);
  },
  
  // Scheduled handler for cleanup and reporting
  async scheduled(event, env, ctx) {
    console.log('Running scheduled task:', event.cron);
    
    // Run cleanup handler
    const cleanupHandler = new CleanupHandler(env);
    const cleanupResults = await cleanupHandler.handleScheduled(event);
    console.log('Cleanup results:', cleanupResults);
    
    // Generate daily usage report
    const date = new Date().toISOString().split('T')[0];
    const usage = await env.DB.prepare(`
      SELECT 
        COUNT(*) as file_count,
        SUM(duration_seconds) / 60 as total_minutes,
        SUM(cost_cents) as total_cost_cents
      FROM transcription_jobs
      WHERE DATE(created_at) = ?
    `).bind(date).first();
    
    if (usage && usage.file_count > 0) {
      await env.DB.prepare(`
        INSERT INTO daily_usage (date, audio_minutes, cost_cents, file_count)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(date) DO UPDATE SET
          audio_minutes = excluded.audio_minutes,
          cost_cents = excluded.cost_cents,
          file_count = excluded.file_count
      `).bind(
        date,
        usage.total_minutes || 0,
        usage.total_cost_cents || 0,
        usage.file_count
      ).run();
      
      console.log(`Daily usage for ${date}: ${usage.file_count} files, ${usage.total_minutes?.toFixed(2)} minutes, $${(usage.total_cost_cents / 100).toFixed(2)}`);
    }
  }
};