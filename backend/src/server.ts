import { API_PREFIX } from '@groupmatch/shared';
import { createApp } from './app.js';
import { env } from './config/env.js';

createApp().listen(env.port, () => {
  console.log(`GroupMatch API: http://localhost:${env.port}${API_PREFIX}/health`);
});
