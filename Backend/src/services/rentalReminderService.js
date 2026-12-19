import db from '../config/db.js';
import { notify } from './notifyService.js';

export const notifyRentalReminder = async ({
  rentalId = null,
  propertyId = null,
  kind,
  userId,
  type,
  title,
  body,
  link,
  eventKey,
  critical = false,
}) => {
  if ((rentalId === null) === (propertyId === null)) {
    throw new Error('Exactly one rental or property is required for a reminder.');
  }

  const [result] = await db.query(
    `INSERT IGNORE INTO rental_reminders (rental_id, property_id, kind, user_id)
     VALUES (?, ?, ?, ?)`,
    [rentalId, propertyId, kind, userId]
  );
  if (!result.affectedRows) return false;

  const subjectId = rentalId ?? propertyId;
  try {
    const delivered = await notify(userId, {
      type,
      title,
      body,
      link,
      channels: ['in_app', 'email'],
      critical,
      eventKey: eventKey || `rental_reminder:${kind}:${subjectId}:${userId}`,
      data: { link },
    });
    if (delivered === false) throw new Error('Failed to create the in-app reminder notification.');
  } catch (error) {
    await db.query(
      `DELETE FROM rental_reminders
       WHERE rental_id <=> ? AND property_id <=> ? AND kind = ? AND user_id = ?`,
      [rentalId, propertyId, kind, userId]
    );
    throw error;
  }
  return true;
};
