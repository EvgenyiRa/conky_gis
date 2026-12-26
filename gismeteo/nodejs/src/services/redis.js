const redis = require('redis'),
      configs = require('../configs/configs.js');

const client = redis.createClient({
  url: `redis://${configs.redis.host}:${configs.redis.port}`
});

client.on('error', (err) => {
  console.error('Redis error:', err);
});

client.connect()
  .then(() => {
    console.log('Redis connected');
  })
  .catch((err) => {
    console.error('Redis connect failed:', err);
  });

module.exports.client = client;
