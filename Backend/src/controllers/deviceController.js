import db from '../config/db.js';

export const registerDevice = async (req, res) => {
  const { fcm_token: fcmToken, device_type: deviceType } = req.body;

  try {
    await db.query(
      `INSERT INTO device_tokens (user_id, fcm_token, device_type)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), device_type = VALUES(device_type), updated_at = CURRENT_TIMESTAMP`,
      [req.user.id, fcmToken, deviceType]
    );
    return res.status(201).json({ message: 'تم تسجيل الجهاز بنجاح' });
  } catch (error) {
    console.error('Error registering device token:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء تسجيل الجهاز' });
  }
};

export const removeDevice = async (req, res) => {
  try {
    const [result] = await db.query(
      'DELETE FROM device_tokens WHERE fcm_token = ? AND user_id = ?',
      [req.params.token, req.user.id]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ message: 'رمز الجهاز غير موجود أو لا يخص حسابك' });
    }
    return res.json({ message: 'تم إلغاء تسجيل الجهاز' });
  } catch (error) {
    console.error('Error removing device token:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء إلغاء تسجيل الجهاز' });
  }
};
