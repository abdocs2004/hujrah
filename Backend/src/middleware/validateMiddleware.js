import { ZodError } from 'zod';

/**
 * Express middleware to validate request payload (body, query, params) against a Zod schema.
 * Returns formatted 400 with specific Arabic message identifying the field and error.
 */
export const validateRequest = (schema) => async (req, res, next) => {
  try {
    const validated = await schema.parseAsync({
      body: req.body,
      query: req.query,
      params: req.params,
    });

    if (validated.body !== undefined) req.body = validated.body;
    if (validated.query !== undefined) req.query = validated.query;
    if (validated.params !== undefined) req.params = validated.params;

    return next();
  } catch (error) {
    if (error instanceof ZodError) {
      const issues = error.issues;
      const firstIssue = issues[0];
      const fieldPath = firstIssue.path
        .filter((part) => part !== 'body' && part !== 'query' && part !== 'params')
        .join('.');

      return res.status(400).json({
        message: firstIssue.message || 'بيانات الإدخال غير صالحة',
        field: fieldPath || undefined,
        errors: issues.map((err) => ({
          field: err.path.filter((p) => p !== 'body' && p !== 'query' && p !== 'params').join('.'),
          message: err.message,
        })),
      });
    }

    return res.status(400).json({ message: 'حدث خطأ أثناء التحقق من البيانات المدخلة' });
  }
};
