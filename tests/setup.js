process.env.RATE_LIMIT_CAPACITY = '1000';
process.env.RATE_LIMIT_REFILL_PER_SEC = '1000';
process.env.BASE_URL = 'http://localhost:3000';
require('dotenv').config({quiet: true});