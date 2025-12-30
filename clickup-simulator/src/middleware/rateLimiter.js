// Rate limiter: 100 requests per minute per token
const rateLimitStore = new Map();

const RATE_LIMIT_WINDOW = 60000; // 1 minute in milliseconds
const RATE_LIMIT_MAX_REQUESTS = 100;

export function rateLimiter(req, res, next) {
  // Get token from Authorization header or use IP as fallback
  const token = req.headers.authorization || req.ip || 'default';
  const now = Date.now();

  // Initialize or get existing rate limit data
  if (!rateLimitStore.has(token)) {
    rateLimitStore.set(token, {
      requests: [],
      resetTime: now + RATE_LIMIT_WINDOW
    });
  }

  const limitData = rateLimitStore.get(token);

  // Remove requests outside the current window
  limitData.requests = limitData.requests.filter(
    timestamp => now - timestamp < RATE_LIMIT_WINDOW
  );

  // Check if rate limit exceeded
  if (limitData.requests.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldestRequest = Math.min(...limitData.requests);
    const retryAfter = Math.ceil((oldestRequest + RATE_LIMIT_WINDOW - now) / 1000);

    res.set({
      'X-RateLimit-Limit': RATE_LIMIT_MAX_REQUESTS,
      'X-RateLimit-Remaining': 0,
      'X-RateLimit-Reset': new Date(oldestRequest + RATE_LIMIT_WINDOW).toISOString(),
      'Retry-After': retryAfter
    });

    return res.status(429).json({
      error: 'Rate limit exceeded',
      message: `Too many requests. Limit is ${RATE_LIMIT_MAX_REQUESTS} requests per minute.`,
      retry_after_seconds: retryAfter
    });
  }

  // Add current request
  limitData.requests.push(now);
  
  // Set rate limit headers
  res.set({
    'X-RateLimit-Limit': RATE_LIMIT_MAX_REQUESTS,
    'X-RateLimit-Remaining': RATE_LIMIT_MAX_REQUESTS - limitData.requests.length,
    'X-RateLimit-Reset': new Date(now + RATE_LIMIT_WINDOW).toISOString()
  });

  next();
}

// Cleanup old entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [token, data] of rateLimitStore.entries()) {
    data.requests = data.requests.filter(
      timestamp => now - timestamp < RATE_LIMIT_WINDOW
    );
    if (data.requests.length === 0) {
      rateLimitStore.delete(token);
    }
  }
}, 60000);
