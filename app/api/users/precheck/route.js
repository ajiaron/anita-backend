// app/api/users/precheck/route.js
import { getDB } from '@/lib/db';

export const runtime = 'nodejs'; // ensure Node runtime on Vercel/Next

// POST /api/users/precheck
// body: { email, phone }
// goal: make sure email + phone are NOT already in use in *your* DB
export async function POST(req) {

  const db = getDB();
  console.log("test")
  let body;
  try {
    body = await req.json();
  } catch (e) {
    return new Response('Invalid JSON body', { status: 400 });
  }

  let { email, phone } = body || {};

  // Basic validation
  email = typeof email === 'string' ? email.trim().toLowerCase() : '';
  phone = typeof phone === 'string' ? phone.trim() : '';

  if (!email && !phone) {
    return new Response('Missing email or phone', { status: 400 });
  }

  try {
    // Check email if provided
    if (email) {
      const [emailRows] = await db.execute(
        'SELECT id FROM users WHERE email = ? LIMIT 1',
        [email]
      );
  
      if (emailRows.length > 0) {
        return Response.json(
          {
            ok: false,
            field: 'email',
            message: 'Email already in use',
          },
          { status: 409 }
        );
      }
    }

    // Check phone if provided
    if (phone) {
      const [phoneRows] = await db.execute(
        'SELECT id FROM users WHERE phone = ? LIMIT 1',
        [phone]
      );

      if (phoneRows.length > 0) {
        return Response.json(
          {
            ok: false,
            field: 'phone',
            message: 'Phone number already in use',
          },
          { status: 409 }
        );
      }
    }

    // If we got here, both are free (or whichever was provided)
    return Response.json({ ok: true }, { status: 200 });
  } catch (err) {
    console.error('DB error in /api/users/precheck:', err);
    return new Response('Database error', { status: 500 });
  }
}
