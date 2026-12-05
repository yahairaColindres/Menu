const express = require('express');
const router = express.Router();
const db = require('../db');

// Migración automática e idempotente para la tabla pendientes (local y TiDB Cloud)
let tableReadyPromise = null;
function ensurePendientesTable() {
    if (!tableReadyPromise) {
        tableReadyPromise = (async () => {
            try {
                await db.query(`
                    CREATE TABLE IF NOT EXISTS pendientes (
                        id INT AUTO_INCREMENT PRIMARY KEY,
                        titulo VARCHAR(255) NOT NULL,
                        nota TEXT NULL,
                        categoria VARCHAR(80) NOT NULL DEFAULT 'General',
                        completado TINYINT(1) NOT NULL DEFAULT 0,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                    )
                `);
            } catch (err) {
                console.error('⚠️ [PENDIENTES] Error creando tabla pendientes:', err.message);
                tableReadyPromise = null;
            }
        })();
    }
    return tableReadyPromise;
}

ensurePendientesTable();

// Listar todos los pendientes (no completados primero, más recientes arriba)
router.get('/', async (req, res) => {
    try {
        await ensurePendientesTable();
        const [rows] = await db.query(
            'SELECT id, titulo, nota, categoria, completado, created_at FROM pendientes ORDER BY completado ASC, id DESC'
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Crear nuevo pendiente
router.post('/', async (req, res) => {
    const { titulo, nota, categoria } = req.body;
    if (!titulo || !titulo.trim()) {
        return res.status(400).json({ error: 'El título es requerido' });
    }
    try {
        await ensurePendientesTable();
        const [result] = await db.query(
            'INSERT INTO pendientes (titulo, nota, categoria, completado) VALUES (?, ?, ?, 0)',
            [titulo.trim(), nota ? nota.trim() : '', categoria || 'General']
        );
        const [rows] = await db.query('SELECT * FROM pendientes WHERE id = ?', [result.insertId]);
        res.json(rows[0] || { id: result.insertId, titulo: titulo.trim(), nota: nota || '', categoria: categoria || 'General', completado: 0 });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Editar pendiente
router.put('/:id', async (req, res) => {
    const { titulo, nota, categoria, completado } = req.body;
    if (!titulo || !titulo.trim()) {
        return res.status(400).json({ error: 'El título es requerido' });
    }
    try {
        await ensurePendientesTable();
        await db.query(
            'UPDATE pendientes SET titulo = ?, nota = ?, categoria = ?, completado = ? WHERE id = ?',
            [titulo.trim(), nota ? nota.trim() : '', categoria || 'General', completado ? 1 : 0, req.params.id]
        );
        const [rows] = await db.query('SELECT * FROM pendientes WHERE id = ?', [req.params.id]);
        res.json(rows[0] || { id: Number(req.params.id) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Marcar / desmarcar completado
router.patch('/:id/toggle', async (req, res) => {
    try {
        await ensurePendientesTable();
        await db.query(
            'UPDATE pendientes SET completado = CASE WHEN completado = 1 THEN 0 ELSE 1 END WHERE id = ?',
            [req.params.id]
        );
        const [rows] = await db.query('SELECT * FROM pendientes WHERE id = ?', [req.params.id]);
        res.json(rows[0] || { success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Limpiar todos los completados
router.delete('/clear-completados', async (req, res) => {
    try {
        await ensurePendientesTable();
        await db.query('DELETE FROM pendientes WHERE completado = 1');
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Eliminar un pendiente
router.delete('/:id', async (req, res) => {
    try {
        await ensurePendientesTable();
        await db.query('DELETE FROM pendientes WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
