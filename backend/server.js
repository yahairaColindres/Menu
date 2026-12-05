const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const app = express();

// CORS: en producción permite el dominio del frontend (FRONTEND_URL); en local permite todo
const corsOptions = process.env.NODE_ENV === 'production'
    ? {
        origin: (origin, callback) => {
            const allowed = process.env.FRONTEND_URL
                ? process.env.FRONTEND_URL.split(',').map(u => u.trim())
                : [];
            if (!origin || allowed.length === 0 || allowed.includes(origin)) {
                callback(null, true);
            } else {
                callback(new Error('Not allowed by CORS'));
            }
        },
        credentials: true
    }
    : undefined; // undefined = permite todo en desarrollo

app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check para Railway
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Importar rutas
const categoriasRoutes = require('./routes/categorias');
const recetasRoutes = require('./routes/recetas');
const listaComprasRoutes = require('./routes/listaCompras.js');
const menuDiarioRoutes = require('./routes/menuDiario');
const pendientesRoutes = require('./routes/pendientes');

app.use('/api/categorias', categoriasRoutes);
app.use('/api/recetas', recetasRoutes);
app.use('/api/lista-compras', listaComprasRoutes);
app.use('/api/menu-diario', menuDiarioRoutes);
app.use('/api/pendientes', pendientesRoutes);

// Servir frontend en producción si existe la carpeta compilada dist
const frontendDist = path.join(__dirname, '../frontend/dist');
if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('{*splat}', (req, res) => {
        if (!req.path.startsWith('/api')) {
            res.sendFile(path.join(frontendDist, 'index.html'));
        }
    });
}

const PORT = process.env.PORT || 7001;
app.listen(PORT, () => console.log(`Servidor corriendo en http://localhost:${PORT}`));

// Auto-ping para mantener Render despierto 24/7 sin necesidad de servicios externos
const appUrl = process.env.RENDER_EXTERNAL_URL || 'https://menu-compras.onrender.com';
setInterval(async () => {
    try {
        const res = await fetch(`${appUrl}/health`);
        if (res.ok) console.log('⏰ [AUTO-PING] Servidor activo (Render despierto)');
    } catch (e) {
        console.warn('⚠️ [AUTO-PING] Fallo ping interno:', e.message);
    }
}, 10 * 60 * 1000);

// Keep-alive a la base de datos cada 4 minutos para evitar timeout de sockets
const db = require('./db');
setInterval(async () => {
    try {
        await db.query('SELECT 1');
    } catch (e) {
        console.warn('⚠️ [DB KEEPALIVE] Ping fallido:', e.message);
    }
}, 4 * 60 * 1000);

// Prevenir caídas del proceso por errores no capturados o desconexiones
process.on('uncaughtException', (err) => {
    console.error('💥 [CRASH PREVENTION] Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('💥 [CRASH PREVENTION] Unhandled Rejection:', reason);
});
