module.exports = {
  apps: [
    {
      name: 'tripmates',
      script: 'server.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '350M',
      env: {
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        PORT: 3123
      }
    }
  ]
};
