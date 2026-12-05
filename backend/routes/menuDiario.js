const express = require('express');
const router = express.Router();
const db = require('../db');

const VALID_TIPOS = ['desayuno', 'almuerzo', 'bebe'];

// Migración automática e idempotente para soportar tipo ('desayuno' | 'almuerzo' | 'bebe')
// Funciona tanto en MySQL local como en la base de datos en línea (TiDB Cloud / Render)
let schemaReadyPromise = null;
function ensureMenuSchema() {
    if (!schemaReadyPromise) {
        schemaReadyPromise = (async () => {
            try {
                const [cols] = await db.query(
                    `SELECT COLUMN_NAME
                     FROM INFORMATION_SCHEMA.COLUMNS
                     WHERE TABLE_SCHEMA = DATABASE()
                       AND TABLE_NAME = 'menu_diario'
                       AND COLUMN_NAME = 'tipo'`
                );
                if (cols.length === 0) {
                    console.log('🛠️ [MIGRACIÓN] Agregando columna tipo a menu_diario...');
                    await db.query(
                        `ALTER TABLE menu_diario ADD COLUMN tipo VARCHAR(20) NOT NULL DEFAULT 'almuerzo'`
                    );
                    await db.query(
                        `UPDATE menu_diario m
                         JOIN recetas r ON m.receta_id = r.id
                         LEFT JOIN categorias c ON r.categoria_id = c.id
                         SET m.tipo = 'bebe'
                         WHERE LOWER(COALESCE(c.nombre, '')) LIKE '%bebé%'
                            OR LOWER(COALESCE(c.nombre, '')) LIKE '%bebe%'`
                    );
                    console.log('✅ [MIGRACIÓN] Columna tipo lista en menu_diario');
                }
            } catch (err) {
                console.error('⚠️ [MIGRACIÓN] Error verificando columna tipo en menu_diario:', err.message);
                schemaReadyPromise = null;
            }
        })();
    }
    return schemaReadyPromise;
}

ensureMenuSchema();

// Obtener menú por rango de fechas (ej: ?start=2025-01-01&end=2025-01-07)
router.get('/', async (req, res) => {
    const { start, end } = req.query;
    if (!start || !end) {
        return res.status(400).json({ error: 'Se requiere start y end' });
    }
    try {
        await ensureMenuSchema();
        const [rows] = await db.query(
            `SELECT m.id,
                    DATE_FORMAT(m.fecha, '%Y-%m-%d') as fecha,
                    m.receta_id,
                    COALESCE(m.tipo, 'almuerzo') as tipo,
                    r.nombre as receta_nombre,
                    r.imagen,
                    r.tiempo,
                    c.nombre as categoria_nombre
             FROM menu_diario m
             JOIN recetas r ON m.receta_id = r.id
             LEFT JOIN categorias c ON r.categoria_id = c.id
             WHERE m.fecha BETWEEN ? AND ?
             ORDER BY FIELD(COALESCE(m.tipo, 'almuerzo'), 'desayuno', 'almuerzo', 'bebe'), m.id`,
            [start, end]
        );
        // Agrupar por fecha (formato YYYY-MM-DD limpio)
        const menuMap = {};
        rows.forEach(row => {
            const fechaKey = row.fecha;
            if (!menuMap[fechaKey]) menuMap[fechaKey] = [];
            menuMap[fechaKey].push(row);
        });
        res.json(menuMap);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Asignar receta a una fecha y tipo (REEMPLAZA solo la receta anterior del mismo tipo: desayuno, almuerzo o bebe)
router.post('/', async (req, res) => {
    const { fecha, receta_id, tipo } = req.body;
    if (!fecha || !receta_id) {
        return res.status(400).json({ error: 'fecha y receta_id requeridos' });
    }
    try {
        await ensureMenuSchema();

        let tipoFinal = typeof tipo === 'string' ? tipo.toLowerCase().trim() : '';
        if (!VALID_TIPOS.includes(tipoFinal)) {
            const [recetaInfo] = await db.query(
                `SELECT c.nombre as categoria_nombre
                 FROM recetas r LEFT JOIN categorias c ON r.categoria_id = c.id
                 WHERE r.id = ?`,
                [receta_id]
            );
            const cat = (recetaInfo[0]?.categoria_nombre || '').toLowerCase();
            if (cat.includes('bebé') || /\bbebe\b/.test(cat)) {
                tipoFinal = 'bebe';
            } else if (cat.includes('desayun')) {
                tipoFinal = 'desayuno';
            } else {
                tipoFinal = 'almuerzo';
            }
        }

        // Reemplazar SOLO el mismo tipo en esa fecha (desayuno no borra almuerzo ni bebé, y viceversa)
        await db.query(
            'DELETE FROM menu_diario WHERE fecha = ? AND tipo = ?',
            [fecha, tipoFinal]
        );

        const [result] = await db.query(
            'INSERT INTO menu_diario (fecha, receta_id, tipo) VALUES (?, ?, ?)',
            [fecha, receta_id, tipoFinal]
        );
        res.json({ id: result.insertId, fecha, receta_id, tipo: tipoFinal });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Eliminar una entrada
router.delete('/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM menu_diario WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Limpiar un día completo
router.delete('/day/:fecha', async (req, res) => {
    try {
        await db.query('DELETE FROM menu_diario WHERE fecha = ?', [req.params.fecha]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Limpiar todo (con opción de fechas)
router.delete('/clear-all', async (req, res) => {
    try {
        await db.query('DELETE FROM menu_diario');
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;