import db from '../config/db.js';
import { z } from 'zod';

const universityResponseSchema = z.array(z.object({
  id: z.number().int().positive(),
  name: z.string(),
  slug: z.string(),
  city: z.string(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
}));

export const getUniversities = async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT id, name, slug, city, latitude, longitude FROM universities ORDER BY id ASC'
    );
    return res.json(universityResponseSchema.parse(rows.map((row) => ({
      ...row,
      latitude: row.latitude === null ? null : Number(row.latitude),
      longitude: row.longitude === null ? null : Number(row.longitude),
    }))));
  } catch (error) {
    console.error('Error fetching universities:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب الجامعات' });
  }
};
