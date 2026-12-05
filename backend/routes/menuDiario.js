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

// Historial de última vez que se usó cada receta respecto a una fecha de referencia (?fecha=YYYY-MM-DD)
router.get('/historial', async (req, res) => {
    const refFecha = req.query.fecha || new Date().toISOString().slice(0, 10);
    try {
        await ensureMenuSchema();
        const [rows] = await db.query(
            `SELECT m.receta_id,
                    DATE_FORMAT(m.fecha, '%Y-%m-%d') as fecha,
                    COALESCE(m.tipo, 'almuerzo') as tipo,
                    DATEDIFF(?, m.fecha) as dias_diferencia
             FROM menu_diario m
             ORDER BY m.fecha DESC`,
            [refFecha]
        );

        // Para cada receta_id, elegir la ocurrencia más relevante respecto a refFecha:
        // 1) Si existe en fecha anterior (dias_diferencia > 0): la más reciente antes de refFecha (menor dias_diferencia > 0)
        // 2) Si no, si existe el mismo día (dias_diferencia === 0)
        // 3) Si no, la más cercana en fecha futura (menor |dias_diferencia|)
        const historial = {};
        const grouped = {};
        for (const row of rows) {
            if (!grouped[row.receta_id]) grouped[row.receta_id] = [];
            grouped[row.receta_id].push(row);
        }

        for (const [recetaId, list] of Object.entries(grouped)) {
            const anteriores = list.filter(x => x.dias_diferencia > 0).sort((a, b) => a.dias_diferencia - b.dias_diferencia);
            const mismoDia = list.filter(x => x.dias_diferencia === 0);
            const futuras = list.filter(x => x.dias_diferencia < 0).sort((a, b) => Math.abs(a.dias_diferencia) - Math.abs(b.dias_diferencia));

            let chosen = null;
            let direccion = 'antes';
            if (anteriores.length > 0) {
                chosen = anteriores[0];
                direccion = 'antes';
            } else if (mismoDia.length > 0) {
                chosen = mismoDia[0];
                direccion = 'mismo_dia';
            } else if (futuras.length > 0) {
                chosen = futuras[0];
                direccion = 'despues';
            }

            if (chosen) {
                historial[recetaId] = {
                    ultima_fecha: chosen.fecha,
                    dias_diferencia: Math.abs(chosen.dias_diferencia),
                    tipo: chosen.tipo,
                    direccion
                };
            }
        }

        res.json(historial);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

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

        // Calcular última fecha anterior y días de diferencia en JS (100% compatible con MySQL y TiDB Cloud)
        if (rows.length > 0) {
            const recetaIds = [...new Set(rows.map(r => r.receta_id))];
            const placeholders = recetaIds.map(() => '?').join(',');
            const [prevRows] = await db.query(
                `SELECT receta_id, DATE_FORMAT(fecha, '%Y-%m-%d') as fecha
                 FROM menu_diario
                 WHERE receta_id IN (${placeholders}) AND fecha < ?
                 ORDER BY fecha DESC`,
                [...recetaIds, end]
            );
            const fechasPorReceta = {};
            for (const pr of prevRows) {
                if (!fechasPorReceta[pr.receta_id]) fechasPorReceta[pr.receta_id] = [];
                fechasPorReceta[pr.receta_id].push(pr.fecha);
            }
            for (const row of rows) {
                const fechas = fechasPorReceta[row.receta_id] || [];
                const anterior = fechas.find(f => f < row.fecha);
                if (anterior) {
                    const dCurr = new Date(`${row.fecha}T00:00:00Z`);
                    const dPrev = new Date(`${anterior}T00:00:00Z`);
                    row.ultima_fecha_anterior = anterior;
                    row.dias_desde_anterior = Math.round((dCurr - dPrev) / (1000 * 60 * 60 * 24));
                } else {
                    row.ultima_fecha_anterior = null;
                    row.dias_desde_anterior = null;
                }
            }
        }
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