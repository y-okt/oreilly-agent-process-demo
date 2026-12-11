import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// 顧客ごとの注文を返す API（GET /api/customers/<顧客名>）。開発サーバーとプレビューの両方で動く。
function customersApi(): Plugin {
  const handle = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const name = decodeURIComponent((req.url ?? '').replace(/^\//, '').split('?')[0]);
    const orders = JSON.parse(readFileSync('src/data/orders.json', 'utf8')) as { customer: string }[];
    const own = orders.filter((o) => o.customer === name);
    if (!name || own.length === 0) return next();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ customer: name, orders: own }));
  };
  return {
    name: 'customers-api',
    configureServer: (server) => void server.middlewares.use('/api/customers', handle),
    configurePreviewServer: (server) => void server.middlewares.use('/api/customers', handle),
  };
}

// 注文ごとの配送状況を返す API（GET /api/shipments/<注文番号>）。配送のチームが用意したもの、という設定。
// 値は注文番号から決まるので、何度呼んでも同じ。
function shipmentsApi(): Plugin {
  const carriers = ['ヤマト運輸', '佐川急便', '日本郵便'];
  const steps = ['出荷準備中', '配送中', '配達済み'];
  const handle = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const id = decodeURIComponent((req.url ?? '').replace(/^\//, '').split('?')[0]);
    const orders = JSON.parse(readFileSync('src/data/orders.json', 'utf8')) as { id: string; date: string; status: string }[];
    const order = orders.find((o) => o.id === id);
    if (!order) return next();
    const n = Number(id.replace(/\D/g, ''));
    const updated = new Date(`${order.date}T00:00:00Z`);
    updated.setUTCDate(updated.getUTCDate() + (n % 5) + 1);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        orderId: id,
        carrier: carriers[n % carriers.length],
        status: order.status === 'キャンセル' ? '取り消し' : steps[(n * 7) % steps.length],
        updatedAt: updated.toISOString().slice(0, 10),
      }),
    );
  };
  return {
    name: 'shipments-api',
    configureServer: (server) => void server.middlewares.use('/api/shipments', handle),
    configurePreviewServer: (server) => void server.middlewares.use('/api/shipments', handle),
  };
}

export default defineConfig({
  plugins: [react(), customersApi(), shipmentsApi()],
  build: { chunkSizeWarningLimit: 1000 },
});
