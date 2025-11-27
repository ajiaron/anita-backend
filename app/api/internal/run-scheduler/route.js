// app/api/internal/run-scheduler/route.js
import { processDueReminders } from '@/lib/scheduler';

export const runtime = 'nodejs';

// POST /api/internal/run-scheduler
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
