// app/api/internal/run-scheduler/route.js
import { processDueReminders } from '@/lib/scheduler';

export const runtime = 'nodejs';

// POST /api/internal/run-scheduler
/*
export async function POST(req) {
  // Optional: simple secret for local/prod safety
  //const authHeader = req.headers.get('x-cron-secret');
  //const expected = process.env.CRON_SECRET;

  //if (expected && authHeader !== expected) {
  //  return new Response('Unauthorized', { status: 401 });
  //}

  try {
    const result = await processDueReminders();
    return Response.json(result, { status: 200 });
  } catch (err) {
    console.error('Error in run-scheduler:', err);
    return new Response('Scheduler error', { status: 500 });
  }
}
*/
/*
async function handler(req) {
  const auth = req.headers.get('authorization') || '';
  const expected = process.env.CRON_SECRET;

  if (expected && auth !== `Bearer ${expected}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const result = await processDueReminders();
    return Response.json(result, { status: 200 });
  } catch (err) {
    console.error('Error in run-scheduler:', err);
    return new Response('Internal error', { status: 500 });
  }
}

// Vercel Cron will call GET by default
export async function GET(req) {
  return handler(req);
}

// You *can* also support POST manually if you ever curl it yourself
export async function POST(req) {
  return handler(req);
}*/
async function handler(req) {
  // Optional: simple auth using a shared secret
  const headerSecret = req.headers.get('x-cron-secret');
  const envSecret = process.env.CRON_SECRET;

  if (envSecret && headerSecret !== envSecret) {
    console.warn('Invalid cron secret');
    return new Response('Unauthorized', { status: 401 });
  } 

  try {
    const result = await processDueReminders();
    console.log('[CRON] processDueReminders result:', result);
    return Response.json(result, { status: 200 });
  } catch (err) {
    console.error('[CRON] Scheduler error:', err);
    return new Response('Scheduler error', { status: 500 });
  }
}

// Support both GET and POST so you’re flexible
export { handler as GET, handler as POST };