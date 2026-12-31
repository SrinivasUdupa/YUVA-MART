import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function razorpayLocalApiPlugin() {
  return {
    name: 'yuva-mart-razorpay-local-api',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      for (const [k, v] of Object.entries(env)) {
        if (process.env[k] === undefined) {
          process.env[k] = v;
        }
      }

      const routes = {
        '/api/razorpay/create-order': () => import('./api/razorpay/create-order.js'),
        '/api/razorpay/verify-payment': () => import('./api/razorpay/verify-payment.js'),
        '/api/razorpay/webhook': () => import('./api/razorpay/webhook.js'),
        '/api/razorpay/refund': () => import('./api/razorpay/refund.js'),
        '/api/razorpay/reconcile': () => import('./api/razorpay/reconcile.js'),
        '/api/razorpay/status': () => import('./api/razorpay/status.js'),
      };

      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        const loader = routes[pathname];
        if (!loader) return next();

        const resShim = Object.assign(res, {
          status(code) {
            res.statusCode = code;
            return resShim;
          },
          json(payload) {
            if (!res.headersSent) {
              res.setHeader('Content-Type', 'application/json');
            }
            res.end(JSON.stringify(payload));
            return resShim;
          },
        });

        try {
          const mod = await loader();
          await mod.default(req, resShim);
        } catch (err) {
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err?.message || 'Local API handler error.' }));
          }
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), razorpayLocalApiPlugin()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
  },
});
