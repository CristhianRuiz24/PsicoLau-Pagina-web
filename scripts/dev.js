const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, exec } = require('child_process');

const FRONTEND_PORT = 5500;
const BACKEND_PORT = 3001;
const ROOT_DIR = path.resolve(__dirname, '..');
const BACKEND_DIR = path.resolve(ROOT_DIR, 'backend');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf'
};

// 1. Servidor HTTP Estático para Frontend
const server = http.createServer((req, res) => {
  try {
    const rawUrl = req.url.split('?')[0];
    const decodedUrl = decodeURIComponent(rawUrl);
    let filePath = path.join(ROOT_DIR, decodedUrl);

    // Evitar Directory Traversal
    const relative = path.relative(ROOT_DIR, filePath);
    if (relative.startsWith('..') || path.isAbsolute(relative) === false && relative.includes('..')) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('403 Prohibido');
      return;
    }

    // Si la ruta es un directorio, buscar index.html
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    // Soporte para Clean URLs (ej: /sobre-mi -> /sobre-mi.html)
    if (!fs.existsSync(filePath) && !path.extname(filePath)) {
      if (fs.existsSync(filePath + '.html')) {
        filePath = filePath + '.html';
      }
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`404 No encontrado: ${decodedUrl}`);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    // Desactivar caché en desarrollo para ver cambios de CSS/JS en vivo
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
      'Access-Control-Allow-Origin': '*'
    });

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Error interno del servidor: ${err.message}`);
  }
});

let backendProcess = null;

function cerrarTodo() {
  console.log('\n\n🛑 Deteniendo servidores...');
  if (backendProcess && !backendProcess.killed) {
    try {
      if (process.platform === 'win32') {
        exec(`taskkill /pid ${backendProcess.pid} /T /F`, () => {});
      } else {
        backendProcess.kill('SIGTERM');
      }
    } catch (e) {}
  }
  server.close(() => {
    console.log('✅ Servidores detenidos limpiamente.\n');
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 1500);
}

process.on('SIGINT', cerrarTodo);
process.on('SIGTERM', cerrarTodo);

// 2. Iniciar Servidor Frontend y Backend
server.listen(FRONTEND_PORT, '0.0.0.0', () => {
  // Iniciar Backend
  backendProcess = spawn('node', ['src/index.js'], {
    cwd: BACKEND_DIR,
    stdio: ['inherit', 'pipe', 'pipe'],
    env: { ...process.env, PORT: BACKEND_PORT }
  });

  backendProcess.stdout.on('data', (data) => {
    const msg = data.toString().trim();
    if (msg) console.log(`   [Backend] ${msg}`);
  });

  backendProcess.stderr.on('data', (data) => {
    const msg = data.toString().trim();
    if (msg) console.error(`   [Backend Error] ${msg}`);
  });

  backendProcess.on('close', (code) => {
    if (code !== null && code !== 0) {
      console.log(`\n⚠️ Proceso de backend finalizó con código: ${code}`);
    }
  });

  // Banner informativo
  console.clear();
  console.log('===============================================================');
  console.log('   🌿 PSICOLAU — SERVIDORES LOCALES ACTIVOS');
  console.log('===============================================================');
  console.log(`   🌐 Sitio Web Público:    http://localhost:${FRONTEND_PORT}`);
  console.log(`   🩺 Panel Clínico:         http://localhost:${FRONTEND_PORT}/panel/index.html`);
  console.log(`   ⚙️  Backend API:           http://localhost:${BACKEND_PORT}/api/health`);
  console.log('===============================================================');
  console.log('   Presiona [Ctrl + C] en esta ventana para detener todo.');
  console.log('===============================================================\n');

  // Abrir navegador automáticamente en el Panel Clínico
  const urlAbrir = `http://localhost:${FRONTEND_PORT}/panel/index.html`;
  if (process.platform === 'win32') {
    exec(`start ${urlAbrir}`);
  } else if (process.platform === 'darwin') {
    exec(`open ${urlAbrir}`);
  } else {
    exec(`xdg-open ${urlAbrir}`);
  }
});
