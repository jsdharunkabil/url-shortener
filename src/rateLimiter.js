const redis = require('./redis');

const LUA = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refill = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local data = redis.call('HMGET', key, 'tokens', 'ts')
local tokens = tonumber(data[1]) or capacity
local ts = tonumber(data[2]) or now
tokens = math.min(capacity, tokens + ((now - ts) / 1000) * refill)
local allowed = 0
if tokens >= 1 then tokens = tokens - 1; allowed = 1 end
redis.call('HSET', key, 'tokens', tokens, 'ts', now)
redis.call('PEXPIRE', key, math.ceil(capacity / refill * 1000) * 2)
return { allowed, math.floor(tokens) }
`;

function rateLimiter({ capacity, refillPerSec }) {
  return async (req, res, next) => {
    try {
      const key = `rl:${req.ip}`;
      const [allowed, remaining] = await redis.eval(LUA, {
        keys: [key],
        arguments: [String(capacity), String(refillPerSec), String(Date.now())],
      });
      res.set('X-RateLimit-Remaining', String(remaining));
      if (!allowed) {
        res.set('Retry-After', String(Math.ceil(1 / refillPerSec)));
        return res.status(429).json({ error: 'Too many requests' });
      }
      next();
    } catch (err) {
      next(); // fail open: if Redis is down, don't block users
    }
  };
}

module.exports = rateLimiter;