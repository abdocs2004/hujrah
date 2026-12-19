import db from '../config/db.js';
import { deleteFromCloudinary } from '../config/cloudinary.js';

export const AVAILABLE_UNITS_SQL = `(p.total_units - IFNULL((SELECT SUM(r.units_used) FROM rentals r WHERE r.property_id = p.id AND r.status IN ('pending', 'active')), 0))`;

/**
 * حذف عقار بأمان:
 * - عقار له سجل إيجارات: حذف ناعم (يُخفى ويبقى السجل والتقييمات).
 * - عقار بلا سجل: حذف فعلي مع تنظيف الصور من Cloudinary.
 * - عند وجود إيجارات سارية يُرفض الحذف إلا مع force (للأدمن).
 */
export const removeProperty = async (propertyId, { force = false } = {}) => {
  const connection = await db.getConnection();
  const publicIds = [];
  try {
    await connection.beginTransaction();
    const [[property]] = await connection.query(
      'SELECT id, owner_id, title, image_public_id, deleted_at FROM properties WHERE id = ? FOR UPDATE',
      [propertyId]
    );
    if (!property || property.deleted_at) {
      await connection.rollback();
      return { status: 'not_found' };
    }
    const [[active]] = await connection.query(
      "SELECT COUNT(*) AS count FROM rentals WHERE property_id = ? AND status IN ('pending', 'active')",
      [propertyId]
    );
    if (Number(active.count) > 0 && !force) {
      await connection.rollback();
      return { status: 'blocked', activeRentals: Number(active.count), property };
    }
    const [[history]] = await connection.query('SELECT COUNT(*) AS count FROM rentals WHERE property_id = ?', [propertyId]);

    await connection.query("UPDATE rentals SET status = 'cancelled', expires_at = NULL WHERE property_id = ? AND status = 'pending'", [propertyId]);
    await connection.query("UPDATE rental_requests SET status = 'cancelled', responded_at = NOW() WHERE property_id = ? AND status = 'pending'", [propertyId]);
    await connection.query('DELETE FROM favorites WHERE property_id = ?', [propertyId]);

    let mode;
    if (Number(history.count) > 0) {
      await connection.query(
        "UPDATE properties SET deleted_at = NOW(), availability_status = 'paused' WHERE id = ?",
        [propertyId]
      );
      mode = 'archived';
    } else {
      const [images] = await connection.query('SELECT public_id FROM property_images WHERE property_id = ?', [propertyId]);
      images.forEach((row) => row.public_id && publicIds.push(row.public_id));
      if (property.image_public_id) publicIds.push(property.image_public_id);
      await connection.query('DELETE FROM properties WHERE id = ?', [propertyId]);
      mode = 'deleted';
    }
    await connection.commit();
    await Promise.all(publicIds.map((id) => deleteFromCloudinary(id)));
    return { status: 'ok', mode, property };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};
