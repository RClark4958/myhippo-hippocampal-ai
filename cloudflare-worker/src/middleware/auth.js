// Simple authentication middleware
export function requireAuth(handler, env) {
  return async (request) => {
    // Skip auth for dashboard and health check
    const url = new URL(request.url);
    const publicPaths = ['/', '/dashboard', '/api/health'];
    if (publicPaths.includes(url.pathname)) {
      return handler(request, env);
    }
    
    // Check for API key in header or query param
    const apiKey = request.headers.get('X-API-Key') || 
                   url.searchParams.get('api_key');
    
    // Get the configured API key from environment
    const validApiKey = env.API_KEY;
    
    // If no API key is configured, allow access (for backward compatibility)
    if (!validApiKey) {
      return handler(request, env);
    }
    
    // Validate API key
    if (!apiKey || apiKey !== validApiKey) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    return handler(request, env);
  };
}

// Rate limiting using KV store
export async function rateLimit(request, env) {
  // Skip rate limiting if CACHE is not configured
  if (!env.CACHE) {
    return { allowed: true };
  }
  
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = `rate_limit:${ip}`;
  const now = Date.now();
  const window = 60000; // 1 minute window
  const limit = 100; // 100 requests per minute
  
  try {
    // Get current count
    const data = await env.CACHE.get(key, 'json');
    
    if (!data || now - data.timestamp > window) {
      // New window
      await env.CACHE.put(key, JSON.stringify({
        count: 1,
        timestamp: now
      }), {
        expirationTtl: 60
      });
      return { allowed: true, remaining: limit - 1 };
    }
    
    if (data.count >= limit) {
      return { 
        allowed: false, 
        remaining: 0,
        retryAfter: window - (now - data.timestamp)
      };
    }
    
    // Increment count
    await env.CACHE.put(key, JSON.stringify({
      count: data.count + 1,
      timestamp: data.timestamp
    }), {
      expirationTtl: 60
    });
    
    return { allowed: true, remaining: limit - data.count - 1 };
  } catch (error) {
    console.error('Rate limit error:', error);
    return { allowed: true }; // Fail open
  }
}

// Basic access logging
export function logAccess(request, response) {
  const url = new URL(request.url);
  const log = {
    timestamp: new Date().toISOString(),
    method: request.method,
    path: url.pathname,
    status: response.status,
    ip: request.headers.get('CF-Connecting-IP'),
    country: request.cf?.country,
    userAgent: request.headers.get('User-Agent')
  };
  
  console.log('Access:', JSON.stringify(log));
}