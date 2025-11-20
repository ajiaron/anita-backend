import { getDB } from '@/lib/db';
import { randomUUID } from 'crypto';

export const runtime = 'nodejs'; // ensure Node runtime

// POST /api/users
// body: { phone, name?, timezone? }
export async function POST(req) {
  const db = getDB();
  let body;

  try {
    body = await req.json()
  } catch(err) {
    return new Response("Invalid JSON", { status: 400 })
  }

  const {
    cognitoSub,
    email,
    password,
    phone,
    firstName,
    lastName,
    timezone
  } = body

  if (!cognitoSub) {
    return new Response("Missing Cognito ID", { status: 400 })
  }

  try {
    const [rows] = await db.execute(
      `INSERT INTO users (id, email, password, phone, firstName, lastName, timezone)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, [cognitoSub, email ?? null, password ?? null, phone ?? null, firstName ?? null, lastName ?? null, timezone ?? null]
    )
    return Response.json({ ok: true, id: cognitoSub}, {status: 201 })
  } catch(err) {
    console.error("POST /users error:", err)
    return new Response("DB error", { status: 500 })
  }
}

// GET /api/users?id=123
export async function GET(req) {
  const db = getDB()
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')

  if (!id) {
    return new Response("missing id", { status: 400 })
  }

  try {
    const [rows] = await db.execute(`
      SELECT
      id, email, phone, firstName, lastName,
      timezone, phoneVerified, emailVerified,
      twilioNumber, isPremium, createdAt
      FROM users
      WHERE id = ?
      LIMIT 1
      `, [id]
    )
    if (rows.length === 0) {
      return new Response("User not found", { status: 404 })
    }
    return Response.json(rows[0])

  } catch(err) {
    console.error("GET /users DB error", err)
    return new Response("DB error", { status: 500 })
  }
}

// PUT /api/users
export async function PUT(req) {
  const db = getDB();

  let body;
  try {
    body = await req.json();
  } catch (err) {
    return new Response('Invalid JSON', { status: 400 });
  }

  const {
    id,          
    email,
    phone,
    firstName,
    lastName,
    timezone,
    phoneVerified,
    emailVerified,
    isPremium,
  } = body;
  if (!id) {
    return new Response('Missing id', { status: 400 });
  }
  try {
    await db.execute(
      `UPDATE users SET
        email = COALESCE(?, email),
        phone = COALESCE(?, phone),
        firstName = COALESCE(?, firstName),
        lastName = COALESCE(?, lastName),
        timezone = COALESCE(?, timezone),
        phoneVerified = COALESCE(?, phoneVerified),
        emailVerified = COALESCE(?, emailVerified),
        isPremium = COALESCE(?, isPremium)
       WHERE id = ?`,
      [
        email,
        phone,
        firstName,
        lastName,
        timezone,
        phoneVerified,
        emailVerified,
        isPremium,
        id,
      ]
    );
    return Response.json({ ok: true });
  } catch (err) {
    console.error('PUT /api/users DB error:', err);
    return new Response('Database error', { status: 500 });
  }

}