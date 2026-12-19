import db from '../config/db.js';
export { createNotification } from '../services/notificationService.js';

// @desc    Get current user's notifications
// @route   GET /api/notifications
// @access  Private
export const getNotifications = async (req, res) => {
  const { id: userId } = req.user;

  try {
    const [rows] = await db.query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
      [userId, req.pagination.limit, (req.pagination.page - 1) * req.pagination.limit]
    );
    const [[totalRow]] = await db.query('SELECT COUNT(*) AS total FROM notifications WHERE user_id = ?', [userId]);
    return res.json(Object.assign(rows, {
      paginationMeta: {
        page: req.pagination.page,
        limit: req.pagination.limit,
        total: Number(totalRow.total),
        totalPages: Math.ceil(Number(totalRow.total) / req.pagination.limit),
      },
    }));
  } catch (error) {
    console.error('Error fetching notifications:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب الإشعارات' });
  }
};

// @desc    Get unread notification count
// @route   GET /api/notifications/unread-count
// @access  Private
export const getUnreadCount = async (req, res) => {
  const { id: userId } = req.user;

  try {
    const [rows] = await db.query(
      'SELECT COUNT(*) AS unread_count FROM notifications WHERE user_id = ? AND is_read = 0',
      [userId]
    );
    return res.json({ unread_count: rows[0].unread_count });
  } catch (error) {
    console.error('Error fetching unread notification count:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب عدد الإشعارات غير المقروءة' });
  }
};

// @desc    Mark a single notification as read
// @route   POST /api/notifications/:id/read
// @access  Private
export const markNotificationRead = async (req, res) => {
  const { id: userId } = req.user;
  const { id: notificationId } = req.params;

  try {
    const [result] = await db.query(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [notificationId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'الإشعار غير موجود' });
    }

    return res.json({ message: 'تم تحديث حالة الإشعار' });
  } catch (error) {
    console.error('Error marking notification as read:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء تحديث الإشعار' });
  }
};

// @desc    Mark all of the current user's notifications as read
// @route   POST /api/notifications/read-all
// @access  Private
export const markAllNotificationsRead = async (req, res) => {
  const { id: userId } = req.user;

  try {
    const [result] = await db.query(
      'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
      [userId]
    );
    return res.json({ updated: result.affectedRows });
  } catch (error) {
    console.error('Error marking all notifications as read:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء تحديث الإشعارات' });
  }
};

// @desc    Delete a notification
// @route   DELETE /api/notifications/:id
// @access  Private
export const deleteNotification = async (req, res) => {
  const { id: userId } = req.user;
  const { id: notificationId } = req.params;

  try {
    const [result] = await db.query(
      'DELETE FROM notifications WHERE id = ? AND user_id = ?',
      [notificationId, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'الإشعار غير موجود' });
    }

    return res.json({ message: 'تم حذف الإشعار' });
  } catch (error) {
    console.error('Error deleting notification:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء حذف الإشعار' });
  }
};
