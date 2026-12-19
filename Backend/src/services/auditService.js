import db from '../config/db.js';

// سجل إجراءات الأدمن. لا يوقف العملية الأساسية عند الفشل.
export const logAdminAction = async (adminId, action, targetType, targetId, reason = null, meta = null, connection = db) => {
  try {
    await connection.query(
      `INSERT INTO admin_audit_log (admin_id, action, target_type, target_id, reason, meta)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [adminId ?? null, action, targetType, targetId ?? null, reason ? String(reason).slice(0, 500) : null, meta ? JSON.stringify(meta) : null]
    );
  } catch (error) {
    console.error('Audit log failed:', error instanceof Error ? error.message : 'Unknown error');
  }
};
