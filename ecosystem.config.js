module.exports = {
  apps: [
    {
      name: "orincore-backend",
      script: "dist/server.js",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      env: {
        NODE_ENV: "production",
      },
      max_memory_restart: "300M",
      // PM2 captures stdout/stderr itself — pino just writes plain JSON
      // lines in production (see src/utils/logger.ts), no extra file
      // transport needed.
      out_file: "logs/out.log",
      error_file: "logs/error.log",
      time: true,
      // We don't call process.send('ready') in server.ts, so wait_ready
      // must stay false — PM2 would otherwise wait indefinitely for a
      // signal the app never sends. kill_timeout gives our own graceful
      // shutdown (server.ts has a 10s force-exit timer) room to finish
      // before PM2's SIGKILL would otherwise cut it off.
      kill_timeout: 12_000,
    },
  ],
};
