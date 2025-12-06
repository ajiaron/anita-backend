// lib/db.js
import mysql from 'mysql2/promise';

let pool;

/**
 * Get a shared MySQL pool connected to PlanetScale.
 */
export function getDB() {
  if (!pool) {
    pool = mysql.createPool({
      uri: process.env.DATABASE_URL,
      waitForConnections: true,
      connectionLimit: 10, // set this higher later
      maxIdle: 10,
      idleTimeout: 60000,
      timezone: 'Z'
    });
  }
  return pool;
}
