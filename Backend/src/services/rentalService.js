import db from '../config/db.js';

export const getPropertyAvailability = async (propertyId, connection = db) => {
  const [[property]] = await connection.query(
    'SELECT total_units FROM properties WHERE id = ? FOR UPDATE',
    [propertyId]
  );
  if (!property) return null;
  const [rentals] = await connection.query(
    "SELECT units_used FROM rentals WHERE property_id = ? AND status IN ('pending', 'active') FOR UPDATE",
    [propertyId]
  );
  const usedUnits = rentals.reduce((sum, rental) => sum + Number(rental.units_used), 0);
  return {
    totalUnits: Number(property.total_units),
    usedUnits,
    availableUnits: Math.max(Number(property.total_units) - usedUnits, 0),
  };
};

export const refreshPropertyAvailability = async (
  propertyId,
  connection = db,
  { markNeedsUpdate = false } = {}
) => {
  const [[property]] = await connection.query(
    'SELECT availability_status, approval_status FROM properties WHERE id = ?',
    [propertyId]
  );
  const availability = await getPropertyAvailability(propertyId, connection);
  if (!property || !availability) return availability;
  if (property.approval_status !== 'approved') return { ...availability, skipped: true };

  let status;
  if (markNeedsUpdate && availability.usedUnits === 0) {
    status = 'needs_update';
  } else if (availability.availableUnits === 0) {
    status = 'rented';
  } else if (property.availability_status === 'paused') {
    return availability;
  } else {
    status = 'available';
  }
  await connection.query(
    `UPDATE properties
     SET availability_status = ?,
         needs_update_at = CASE
           WHEN ? = 'needs_update' THEN COALESCE(needs_update_at, NOW())
           ELSE NULL
         END
     WHERE id = ?`,
    [status, status, propertyId]
  );
  return availability;
};
