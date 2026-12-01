import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { env } from '../src/config/env.js';

const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || '';
const name = (process.env.ADMIN_NAME || 'System Administrator').trim();
const phone = (process.env.ADMIN_PHONE || '+91 90000 00000').trim();

function fail(message) {
  console.error(`Admin bootstrap failed: ${message}`);
  process.exitCode = 1;
}

async function main() {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return fail('set ADMIN_EMAIL to a valid e-mail address.');
  }
  if (password.length < 12) {
    return fail('set ADMIN_PASSWORD to at least 12 characters.');
  }
  if (phone.length < 7) {
    return fail('set ADMIN_PHONE to at least 7 characters.');
  }

  const connection = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    allowPublicKeyRetrieval: true,
  });

  try {
    const [existing] = await connection.query(
      'SELECT user_id, role FROM users WHERE email = ? LIMIT 1',
      [email],
    );

    if (existing.length && existing[0].role !== 'ADMIN') {
      return fail(`an account with this e-mail already exists as ${existing[0].role}.`);
    }

    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);

    if (existing.length) {
      await connection.query(
        `UPDATE users
         SET name = ?, phone = ?, password_hash = ?, is_active = 1
         WHERE user_id = ?`,
        [name, phone, passwordHash, existing[0].user_id],
      );
      console.log(`Updated administrator ${email}.`);
    } else {
      await connection.query(
        `INSERT INTO users (name, email, password_hash, phone, role, is_active)
         VALUES (?, ?, ?, ?, 'ADMIN', 1)`,
        [name, email, passwordHash, phone],
      );
      console.log(`Created administrator ${email}.`);
    }
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('Admin bootstrap failed:', error.message);
  process.exitCode = 1;
});
