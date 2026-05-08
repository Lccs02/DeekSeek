const { createProxyMiddleware } = require('http-proxy-middleware');
const path = require('path');

module.exports = function(app) {
  app.use(
    '/api',
    createProxyMiddleware({
      target: 'http://n5fc2258.natappfree.cc',
      changeOrigin: true,
      ws: true,
      logLevel: 'silent',
      cookieDomainRewrite: 'localhost',
      onProxyRes(proxyRes) {
        const sc = proxyRes.headers['set-cookie'];
        if (Array.isArray(sc) && sc.length) {
          proxyRes.headers['set-cookie'] = sc.map(c =>
            String(c)
              .replace(/;\s*Secure/ig, '')
              .replace(/;\s*SameSite=[^;]+/ig, '; SameSite=Lax')
          );
        }
      }
    })
  );

  const sendRootFile = (res, file) => {
    res.sendFile(path.resolve(__dirname, '..', file));
  };

  app.get('/管理员模式.PNG', (_req, res) => sendRootFile(res, '管理员模式.PNG'));
  app.get('/开始提问.PNG', (_req, res) => sendRootFile(res, '开始提问.PNG'));
  app.get('/历史记录.PNG', (_req, res) => sendRootFile(res, '历史记录.PNG'));
  app.get('/使用说明.PNG', (_req, res) => sendRootFile(res, '使用说明.PNG'));
  app.get('/背景.png', (_req, res) => sendRootFile(res, '背景.png'));
  app.get('/static/背景.png', (_req, res) => sendRootFile(res, '背景.png'));
  app.get('/build/背景.png', (_req, res) => sendRootFile(res, 'build/背景.png'));

  app.get('/kb-local', (_req, res) => {
    try {
      const fs = require('fs');
      const dir = path.join(__dirname, '..', 'baike_math');
      const files = fs.readdirSync(dir);
      const data = [];
      for (const file of files) {
        if (file.toLowerCase().endsWith('.json')) {
          try {
            const content = fs.readFileSync(path.join(dir, file), 'utf8');
            const item = JSON.parse(content);
            if (item && typeof item === 'object') {
              data.push(item);
            }
          } catch {}
        }
      }
      res.json(data);
    } catch (e) {
      res.status(500).json({ error: '读取本地知识库失败' });
    }
  });
};
