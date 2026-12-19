const statusCodes = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  429: 'RATE_LIMITED',
};

export const apiResponseMiddleware = (req, res, next) => {
  const originalJson = res.json.bind(res);
  const requestPath = req.originalUrl.split('?')[0];
  const isLegacy = requestPath.startsWith('/api/')
    && requestPath !== '/api/health'
    && !requestPath.startsWith('/api/v1/');

  if (isLegacy) res.setHeader('Deprecation', 'true');

  res.json = (body) => {
    const status = res.statusCode;
    if (status >= 200 && status < 300) {
      let data = body;
      let meta;
      if (Array.isArray(body) && body.paginationMeta) {
        data = [...body];
        meta = body.paginationMeta;
      } else if (body && body.paginationMeta) {
        ({ paginationMeta: meta, ...data } = body);
      }
      if (req.pagination && Array.isArray(body) && !meta) {
        const { page, limit } = req.pagination;
        const total = body.length;
        data = body.slice((page - 1) * limit, page * limit);
        meta = { page, limit, total, totalPages: Math.ceil(total / limit) };
      }
      return originalJson({ success: true, data, ...(meta ? { meta } : {}) });
    }

    const error = body && typeof body === 'object' ? body : {};
    return originalJson({
      success: false,
      error: {
        code: error.code || statusCodes[status] || 'SERVER_ERROR',
        message: error.message || 'حدث خطأ غير متوقع',
        ...(error.details ? { details: error.details } : {}),
      },
    });
  };

  return next();
};

export const errorResponseMiddleware = (error, req, res, next) => {
  if (error.message === 'Origin غير مسموح به') {
    return res.status(403).json({ code: 'CORS_ORIGIN_DENIED', message: 'هذا المصدر غير مسموح به للوصول إلى المنصة' });
  }
  console.error('Unhandled API error:', error);
  return res.status(500).json({ code: 'INTERNAL_SERVER_ERROR', message: 'حدث خطأ غير متوقع في الخادم' });
};
