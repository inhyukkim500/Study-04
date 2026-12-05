/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// server/src/index.ts의 기본 포트(PORT)와 맞춘다.
const API_PORT = 3001;

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // API 서버(server/)로 넘긴다. xfwd로 실제 접속 IP를 X-Forwarded-For에 실어 보내 IP별 제한이 동작하게 한다.
      '/api': { target: `http://localhost:${API_PORT}`, xfwd: true },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
