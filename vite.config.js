import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // localhost / 127.0.0.1 / 같은 와이파이의 휴대폰 어디서 열어도 접속되도록 모든 주소에서 열기
    host: true,
    allowedHosts: true,
  },
})
