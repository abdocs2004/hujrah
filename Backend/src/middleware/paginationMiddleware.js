import { z } from 'zod';

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1),
  limit: z.coerce.number().int().min(1).max(50),
});

export const paginationMiddleware = (req, res, next) => {
  const rawPage = req.query.page === undefined ? '1' : String(req.query.page);
  const rawLimit = req.query.limit === undefined ? '20' : String(req.query.limit);
  const parsed = paginationSchema.safeParse({ page: rawPage, limit: rawLimit });
  if (!parsed.success) {
    return res.status(400).json({
      code: 'INVALID_PAGINATION',
      message: 'يجب أن تكون page أكبر من صفر وأن يكون limit بين 1 و50',
    });
  }

  req.pagination = parsed.data;
  return next();
};
