const express = require('express');
const router = express.Router();
const db = require('../db');

const normalizeName = (s) =>
    (s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

// Listado oficial de recetas aptas para Menú Bebé (también pueden pertenecer a otra categoría normal)
const BABY_EXACT_NAMES = new Set([
    'sopa de capirotada',
    'arroz blanco',
    'arroz con pollo',
    'chop suey casero',
    'espaguetis con carne',
    'higado con papas',
    'higado con papas guisadas',
    'sopa maggi',
    'pastelitos de carne molida',
    'marmahon',
    'sanguches',
    'huevos rancheros',
    'tortilla espanola',
    'brocoli cocido',
    'ensalada de pepino',
    'ensalada de remolacha con huevo',
    'ensalada de tomate',
    'vegetales al vapor',
    'papilla de avena',
    'papilla de manzana y banano',
    'pollo asado',
    'coditos con jamon',
    'papa cocida y frita en rodajas grandes',
    'mini sandwich',
    'minisandwich',
    'pupusas',
    'rollitos de pan',
    'mini pizza',
    'mini panqueques',
    'empanadas de platano',
    'huevo cocido y aguacate',
    'galleta de avena',
    'galletas de avena',
    'sopa de lentejas',
    'tortillas de arroz',
    'sopa de frijoles',
    'arroz con ensalada',
    'arroz con medallones',
    'frijoles con huevo',
    'mini catrachitas',
    'frijoles parados',
    'guacamole',
    'higado asado',
    'pure de papa',
    'pure de papas',
    'papa con carne molida',
    'tocino',
    'tostadas'
]);

function matchesInitialBabyList(nombre, categoriaNombre) {
    const norm = normalizeName(nombre);
    const catNorm = normalizeName(categoriaNombre);
    if (catNorm === 'bebe' || catNorm.includes('menu bebe') || /\bbebe\b/.test(catNorm)) return true;
    if (norm.includes('papilla') || /\bbebe\b/.test(norm)) return true;
    if (BABY_EXACT_NAMES.has(norm)) return true;
    return false;
}

let recetasSchemaReady = null;
function ensureRecetasSchema() {
    if (!recetasSchemaReady) {
        recetasSchemaReady = (async () => {
            try {
                const [cols] = await db.query(
                    `SELECT COLUMN_NAME
                     FROM INFORMATION_SCHEMA.COLUMNS
                     WHERE TABLE_SCHEMA = DATABASE()
                       AND TABLE_NAME = 'recetas'
                       AND COLUMN_NAME = 'es_bebe'`
                );
                if (cols.length === 0) {
                    console.log('🛠️ [MIGRACIÓN] Agregando columna es_bebe a recetas...');
                    await db.query(
                        `ALTER TABLE recetas ADD COLUMN es_bebe TINYINT(1) NOT NULL DEFAULT 0`
                    );
                    const [allRecetas] = await db.query(
                        `SELECT r.id, r.nombre, c.nombre as categoria_nombre
                         FROM recetas r
                         LEFT JOIN categorias c ON r.categoria_id = c.id`
                    );
                    const idsToMark = allRecetas
                        .filter(r => matchesInitialBabyList(r.nombre, r.categoria_nombre))
                        .map(r => r.id);

                    if (idsToMark.length > 0) {
                        const placeholders = idsToMark.map(() => '?').join(',');
                        await db.query(
                            `UPDATE recetas SET es_bebe = 1 WHERE id IN (${placeholders})`,
                            idsToMark
                        );
                    }
                    console.log(`✅ [MIGRACIÓN] Columna es_bebe lista (${idsToMark.length} recetas marcadas como Bebé)`);
                }
            } catch (err) {
                console.error('⚠️ [MIGRACIÓN] Error verificando es_bebe en recetas:', err.message);
                recetasSchemaReady = null;
            }
        })();
    }
    return recetasSchemaReady;
}

ensureRecetasSchema();

// Obtener todas las recetas (con ingredientes en solo 2 consultas en paralelo — sin N+1)
router.get('/', async (req, res) => {
    try {
        await ensureRecetasSchema();
        const [[recetas], [allIngredientes]] = await Promise.all([
            db.query('SELECT * FROM recetas ORDER BY nombre'),
            db.query('SELECT id, receta_id, nombre, cantidad FROM ingredientes')
        ]);

        const ingMap = {};
        for (const ing of allIngredientes) {
            if (!ingMap[ing.receta_id]) ingMap[ing.receta_id] = [];
            ingMap[ing.receta_id].push({ id: ing.id, nombre: ing.nombre, cantidad: ing.cantidad });
        }

        for (const receta of recetas) {
            receta.ingredientes = ingMap[receta.id] || [];
        }
        res.json(recetas);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Obtener una receta
router.get('/:id', async (req, res) => {
    try {
        await ensureRecetasSchema();
        const [recetas] = await db.query('SELECT * FROM recetas WHERE id = ?', [req.params.id]);
        if (recetas.length === 0) return res.status(404).json({ error: 'No encontrada' });
        const [ingredientes] = await db.query('SELECT id, nombre, cantidad FROM ingredientes WHERE receta_id = ?', [req.params.id]);
        recetas[0].ingredientes = ingredientes;
        res.json(recetas[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Crear receta (con ingredientes, imagen base64 y bandera es_bebe)
router.post('/', async (req, res) => {
    const { nombre, tiempo, instrucciones, imagen, categoria_id, ingredientes, es_bebe } = req.body;
    const parsedCategoryId = (categoria_id !== undefined && categoria_id !== null && categoria_id !== '')
        ? parseInt(categoria_id, 10)
        : null;
    const esBebeVal = es_bebe ? 1 : 0;

    await ensureRecetasSchema();
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [result] = await connection.query(
            'INSERT INTO recetas (nombre, tiempo, instrucciones, imagen, categoria_id, es_bebe) VALUES (?, ?, ?, ?, ?, ?)',
            [nombre, tiempo, instrucciones, imagen || null, parsedCategoryId, esBebeVal]
        );
        const recetaId = result.insertId;
        if (ingredientes && ingredientes.length) {
            for (let ing of ingredientes) {
                await connection.query('INSERT INTO ingredientes (receta_id, nombre, cantidad) VALUES (?, ?, ?)',
                    [recetaId, ing.nombre, ing.cantidad]);
            }
        }
        await connection.commit();
        res.json({ id: recetaId });
    } catch (err) {
        await connection.rollback();
        res.status(500).json({ error: err.message });
    } finally {
        connection.release();
    }
});

// Actualizar receta
router.put('/:id', async (req, res) => {
    const { nombre, tiempo, instrucciones, imagen, categoria_id, ingredientes, es_bebe } = req.body;
    const parsedCategoryId = (categoria_id !== undefined && categoria_id !== null && categoria_id !== '')
        ? parseInt(categoria_id, 10)
        : null;
    const esBebeVal = es_bebe ? 1 : 0;

    await ensureRecetasSchema();
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        await connection.query(
            'UPDATE recetas SET nombre = ?, tiempo = ?, instrucciones = ?, imagen = ?, categoria_id = ?, es_bebe = ? WHERE id = ?',
            [nombre, tiempo, instrucciones, imagen || null, parsedCategoryId, esBebeVal, req.params.id]
        );
        await connection.query('DELETE FROM ingredientes WHERE receta_id = ?', [req.params.id]);
        if (ingredientes && ingredientes.length) {
            for (let ing of ingredientes) {
                await connection.query('INSERT INTO ingredientes (receta_id, nombre, cantidad) VALUES (?, ?, ?)',
                    [req.params.id, ing.nombre, ing.cantidad]);
            }
        }
        await connection.commit();
        res.json({ message: 'OK' });
    } catch (err) {
        await connection.rollback();
        res.status(500).json({ error: err.message });
    } finally {
        connection.release();
    }
});

router.delete('/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM recetas WHERE id = ?', [req.params.id]);
        res.json({ message: 'OK' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
