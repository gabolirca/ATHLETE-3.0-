import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './': el panel funciona servido desde cualquier carpeta (p. ej. lirca.com.mx/mundofit/admin/ en Hostinger).
export default defineConfig({ plugins: [react()], base: './', server: { port: 5173 } });
