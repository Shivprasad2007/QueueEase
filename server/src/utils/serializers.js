export const USER_COLUMNS = 'user_id, name, email, phone, role, is_active, created_at, updated_at';

export function serializeUser(row) {
  return {
    id: row.user_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
