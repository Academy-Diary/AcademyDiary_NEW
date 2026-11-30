import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // host: true → 같은 네트워크의 실기기/에뮬레이터 웹뷰에서 접속 가능
  server: { port: 5174, strictPort: true, host: true },
});
