import { Router, Request, Response } from 'express';
import { swaggerSpec } from '../docs/swagger.spec';

const docsRouter = Router();

/**
 * Endpoint cung cấp Raw JSON OpenAPI Specification
 * Hỗ trợ import vào Postman, Insomnia, Swagger Editor
 * GET /api-docs/swagger.json
 */
docsRouter.get('/swagger.json', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json');
  res.status(200).json(swaggerSpec);
  return;
});

/**
 * Giao diện tương tác trực quan Swagger UI
 * Tích hợp trực tiếp Swagger UI Bundle chính thức từ CDN (không cần cài thêm thư viện phụ thuộc)
 * GET /api-docs
 */
docsRouter.get('/', (_req: Request, res: Response) => {
  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>Swagger UI - DATN Ticketing System</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.11.0/swagger-ui.min.css" />
  <link rel="icon" type="image/png" href="https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.11.0/favicon-32x32.png" sizes="32x32" />
  <style>
    html {
      box-sizing: border-box;
      overflow: -moz-scrollbars-vertical;
      overflow-y: scroll;
    }
    *, *:before, *:after {
      box-sizing: inherit;
    }
    body {
      margin: 0;
      background: #fafafa;
    }
    .topbar {
      display: none;
    }
    .custom-header {
      background: #1e293b;
      color: white;
      padding: 16px 32px;
      font-family: sans-serif;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 2px 4px rgba(0,0,0,0.1);
    }
    .custom-header h1 {
      margin: 0;
      font-size: 1.25rem;
      font-weight: 600;
    }
    .custom-header .badge {
      background: #10b981;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 0.8rem;
      font-weight: 500;
    }
    .custom-header a {
      color: #93c5fd;
      text-decoration: none;
      font-size: 0.9rem;
      margin-left: 16px;
    }
    .custom-header a:hover {
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <div class="custom-header">
    <div>
      <h1>🎫 DATN Ticketing System — API Documentation</h1>
      <small style="color: #94a3b8;">Hệ thống bán vé concert chịu tải cao chống Double-Booking | Tác giả: Lê Vương Khánh</small>
    </div>
    <div>
      <span class="badge">OpenAPI 3.0</span>
      <a href="/api-docs/swagger.json" target="_blank">📥 Tải swagger.json</a>
    </div>
  </div>

  <div id="swagger-ui"></div>

  <script src="https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.11.0/swagger-ui-bundle.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.11.0/swagger-ui-standalone-preset.min.js"></script>
  <script>
    window.onload = function() {
      const ui = SwaggerUIBundle({
        url: '/api-docs/swagger.json',
        dom_id: '#swagger-ui',
        deepLinking: true,
        presets: [
          SwaggerUIBundle.presets.apis,
          SwaggerUIStandalonePreset
        ],
        plugins: [
          SwaggerUIBundle.plugins.DownloadUrl
        ],
        layout: "StandaloneLayout",
        docExpansion: "list",
        filter: true,
        showRequestDuration: true,
        persistAuthorization: true
      });
      window.ui = ui;
    };
  </script>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.status(200).send(html);
  return;
});

export default docsRouter;
