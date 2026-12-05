import React, { useState, useEffect, useRef } from 'react';
import { getMenuDiario, setMenuDiario, getMenuHistorial, deleteMenuDiario, clearMenuDay, useIngredientes, getRecetas, getCategorias } from '../services/api';
import Recetas from './Recetas';
import Modal from './Modal';
import ConfirmDialog from './ConfirmDialog';

// Formato de fecha YYYY-MM-DD en hora local
const formatDateLocal = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const formatFechaCorta = (fechaStr) => {
    if (!fechaStr) return '';
    const [y, m, d] = fechaStr.split('-').map(Number);
    if (!y) return fechaStr;
    return new Date(y, m - 1, d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
};

const formatFechaLarga = (fechaStr) => {
    if (!fechaStr) return '';
    const [y, m, d] = fechaStr.split('-').map(Number);
    if (!y) return fechaStr;
    return new Date(y, m - 1, d).toLocaleDateString('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });
};

const renderRepeticionBadge = (item) => {
    if (item.dias_desde_anterior === null || item.dias_desde_anterior === undefined) return null;
    const dias = Number(item.dias_desde_anterior);
    if (Number.isNaN(dias)) return null;
    const esReciente = dias <= 7;
    return (
        <div style={{
            marginTop: 5,
            fontSize: '0.68rem',
            fontWeight: 800,
            padding: '3px 7px',
            borderRadius: 8,
            background: esReciente ? '#FFF3E0' : '#E8F5E9',
            color: esReciente ? '#E65100' : '#2E7D32',
            border: `1px solid ${esReciente ? '#FFB74D' : '#A5D6A7'}`,
            display: 'inline-block'
        }}>
            {esReciente ? '⚠️' : '🗓️'} Hace {dias} {dias === 1 ? 'día' : 'días'} ({formatFechaCorta(item.ultima_fecha_anterior)})
        </div>
    );
};

const dayColors = [
    { bg: '#FAFAFD', headerBg: '#FFE5E9', border: '#FF8A9B', text: '#D81B60', pill: '#FFF0F2' }, // Lunes
    { bg: '#FAFAF8', headerBg: '#FFE8D6', border: '#FFB074', text: '#E65100', pill: '#FFF3E8' }, // Martes
    { bg: '#FAFBF5', headerBg: '#FFF9C4', border: '#FBC02D', text: '#9E9D24', pill: '#FFFDE7' }, // Miércoles
    { bg: '#F6FBF7', headerBg: '#DCEDC8', border: '#81C784', text: '#2E7D32', pill: '#E8F5E9' }, // Jueves
    { bg: '#F5FCFD', headerBg: '#E0F7FA', border: '#4DD0E1', text: '#00838F', pill: '#E0F2F1' }, // Viernes
    { bg: '#F6FAFF', headerBg: '#E3F2FD', border: '#64B5F6', text: '#1565C0', pill: '#E3F2FD' }, // Sábado
    { bg: '#FAF6FF', headerBg: '#F3E5F5', border: '#BA68C8', text: '#6A1B9A', pill: '#F3E5F5' }  // Domingo
];

// Fotos por defecto cuando aún no se ha elegido comida en cada tiempo
const DEFAULT_BREAKFAST_IMAGE = "https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=800&q=80";
const DEFAULT_FOOD_IMAGE = "https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&w=800&q=80";
const DEFAULT_BABY_IMAGE = "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=80";

const TIPO_LABELS = {
    desayuno: '🍼 Desayuno Bebé',
    almuerzo: '🍴 Almuerzo / Principal',
    bebe: '🍼 Menú Bebé'
};

export default function MenuSemanal() {
    const [semana, setSemana] = useState(0);
    const [menu, setMenu] = useState({});
    const [modalOpen, setModalOpen] = useState(false);
    const [selectedDate, setSelectedDate] = useState('');
    const [selectedTipo, setSelectedTipo] = useState('almuerzo');
    const [historialUso, setHistorialUso] = useState({});
    const [recetaAlerta, setRecetaAlerta] = useState(null);
    const [confirmOpen, setConfirmOpen] = useState(null);
    const [clearDate, setClearDate] = useState(null);
    const [exportOpen, setExportOpen] = useState(false);
    const [exportScope, setExportScope] = useState('semana'); // semana | mes
    const [exportIncluirDesayuno, setExportIncluirDesayuno] = useState(false);
    const [exportIncluirBebe, setExportIncluirBebe] = useState(false);
    const [exportMenuData, setExportMenuData] = useState({});
    const [exportLoading, setExportLoading] = useState(false);
    const [copiadoOk, setCopiadoOk] = useState(false);
    const historialPromiseRef = useRef(null);

    const hoy = new Date();
    const lunes = new Date(hoy);
    lunes.setDate(hoy.getDate() - hoy.getDay() + (hoy.getDay() === 0 ? -6 : 1) + semana * 7);
    const dias = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(lunes);
        d.setDate(lunes.getDate() + i);
        return d;
    });

    const loadMenu = async () => {
        try {
            const start = formatDateLocal(dias[0]);
            const end = formatDateLocal(dias[6]);
            const { data } = await getMenuDiario({ start, end });
            setMenu(data || {});
        } catch (e) {
            console.error("Error al cargar menú:", e);
        }
    };

    useEffect(() => { loadMenu(); }, [semana]);

    // Precargar recetas y categorías en segundo plano para que el selector abra al instante
    useEffect(() => {
        getRecetas().catch(() => {});
        getCategorias().catch(() => {});
    }, []);

    const openPicker = (fechaStr, tipo) => {
        setSelectedDate(fechaStr);
        setSelectedTipo(tipo);
        setRecetaAlerta(null);
        setHistorialUso({});
        setModalOpen(true);
        const promise = getMenuHistorial(fechaStr)
            .then(({ data }) => {
                const map = data || {};
                setHistorialUso(map);
                return map;
            })
            .catch((e) => {
                console.error("Error al cargar historial de recetas:", e);
                return {};
            });
        historialPromiseRef.current = promise;
    };

    const confirmarGuardarReceta = async (receta) => {
        if (!receta || !receta.id) return;

        // 1. Cerrar modales al instante
        setRecetaAlerta(null);
        setModalOpen(false);

        // 2. Reemplazar únicamente el tiempo de comida elegido (desayuno, almuerzo o bebé)
        const tipo = selectedTipo || 'almuerzo';
        const fallbackImg = tipo === 'desayuno'
            ? DEFAULT_BREAKFAST_IMAGE
            : tipo === 'bebe'
                ? DEFAULT_BABY_IMAGE
                : DEFAULT_FOOD_IMAGE;

        const newItem = {
            id: Date.now(),
            fecha: selectedDate,
            receta_id: receta.id,
            tipo,
            receta_nombre: receta.nombre,
            imagen: receta.imagen || fallbackImg,
            tiempo: receta.tiempo,
            categoria_nombre: receta.categoria_nombre || 'Comida'
        };

        setMenu(prev => {
            const existingList = prev[selectedDate] ? [...prev[selectedDate]] : [];
            // Mantener todos los demás tiempos de comida intactos y reemplazar solo el mismo tipo
            const filtered = existingList.filter(item => (item.tipo || 'almuerzo') !== tipo);
            return {
                ...prev,
                [selectedDate]: [...filtered, newItem]
            };
        });

        // 3. Guardar en backend y sincronizar sus ingredientes en la lista de compras
        try {
            await setMenuDiario({ fecha: selectedDate, receta_id: receta.id, tipo });
            if (receta.ingredientes && receta.ingredientes.length) {
                await useIngredientes({ ingredientes: receta.ingredientes });
            }
            await loadMenu();
        } catch (err) {
            console.error("Error guardando receta:", err);
            loadMenu();
        }
    };

    const handleAddReceta = async (receta) => {
        if (!receta || !receta.id) return;

        // Esperar a que termine de cargar el historial si el usuario hizo clic rápido
        let mapaHistorial = historialUso;
        if (historialPromiseRef.current) {
            mapaHistorial = await historialPromiseRef.current;
        }

        // Verificar si esta receta ya fue usada antes para alertar y mantener variedad
        const uso = mapaHistorial?.[receta.id] || mapaHistorial?.[String(receta.id)];
        if (uso) {
            setRecetaAlerta({ receta, uso });
            return;
        }

        await confirmarGuardarReceta(receta);
    };

    const handleRemove = async (id) => {
        if (!id) return;
        await deleteMenuDiario(id);
        loadMenu();
        setConfirmOpen(null);
    };

    const handleClearDay = async (fecha) => {
        await clearMenuDay(fecha);
        loadMenu();
        setClearDate(null);
    };

    const loadExportData = async (scope) => {
        setExportScope(scope);
        setCopiadoOk(false);
        if (scope === 'semana') {
            setExportMenuData(menu || {});
            return;
        }
        // Mes completo del primer día visible
        setExportLoading(true);
        try {
            const ref = dias[0];
            const firstDay = new Date(ref.getFullYear(), ref.getMonth(), 1);
            const lastDay = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
            const { data } = await getMenuDiario({
                start: formatDateLocal(firstDay),
                end: formatDateLocal(lastDay)
            });
            setExportMenuData(data || {});
        } catch (e) {
            console.error('Error cargando menú del mes para exportar:', e);
            setExportMenuData({});
        } finally {
            setExportLoading(false);
        }
    };

    const openExportModal = () => {
        setExportOpen(true);
        setExportIncluirDesayuno(false);
        setExportIncluirBebe(false);
        loadExportData('semana');
    };

    const buildExportText = () => {
        const ref = dias[0];
        let fechasList = [];
        let tituloRango = '';

        if (exportScope === 'semana') {
            fechasList = dias.map(d => ({ date: d, str: formatDateLocal(d) }));
            tituloRango = `Semana del ${formatFechaCorta(fechasList[0].str)} al ${formatFechaCorta(fechasList[6].str)}`;
        } else {
            const year = ref.getFullYear();
            const month = ref.getMonth();
            const totalDays = new Date(year, month + 1, 0).getDate();
            fechasList = Array.from({ length: totalDays }, (_, i) => {
                const d = new Date(year, month, i + 1);
                return { date: d, str: formatDateLocal(d) };
            });
            const mesNombre = ref.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
            tituloRango = mesNombre.charAt(0).toUpperCase() + mesNombre.slice(1);
        }

        const dataSource = exportScope === 'semana' ? (menu || {}) : (exportMenuData || {});
        const lineas = [];

        for (const { date, str } of fechasList) {
            const items = dataSource[str] || [];
            const almuerzos = items.filter(r => r.tipo === 'almuerzo' || (!r.tipo && r.categoria_nombre !== 'Menú Bebé'));
            const desayunos = items.filter(r => r.tipo === 'desayuno');
            const bebes = items.filter(r => r.tipo === 'bebe' || (!r.tipo && r.categoria_nombre === 'Menú Bebé'));

            const partes = [];
            if (almuerzos.length > 0) {
                const nombres = almuerzos.map(x => x.receta_nombre).join(', ');
                partes.push(exportIncluirDesayuno || exportIncluirBebe ? `Almuerzo: ${nombres}` : nombres);
            }
            if (exportIncluirDesayuno && desayunos.length > 0) {
                partes.push(`Desayuno Bebé: ${desayunos.map(x => x.receta_nombre).join(', ')}`);
            }
            if (exportIncluirBebe && bebes.length > 0) {
                partes.push(`Menú Bebé: ${bebes.map(x => x.receta_nombre).join(', ')}`);
            }

            if (partes.length > 0) {
                const diaSemana = date.toLocaleDateString('es-ES', { weekday: 'long' });
                const diaCap = diaSemana.charAt(0).toUpperCase() + diaSemana.slice(1);
                const fechaCorta = date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
                lineas.push(`• *${diaCap} ${fechaCorta}:* ${partes.join(' | ')}`);
            }
        }

        const encabezado = `🍽️ *MENÚ DE ALMUERZOS*\n📅 ${tituloRango}\n`;
        if (lineas.length === 0) {
            return `${encabezado}\n(No hay comidas agendadas en este período)`;
        }
        return `${encabezado}\n${lineas.join('\n')}`;
    };

    const handleCopyExport = async () => {
        const text = buildExportText();
        try {
            await navigator.clipboard.writeText(text);
            setCopiadoOk(true);
            setTimeout(() => setCopiadoOk(false), 2500);
        } catch {
            // Fallback para navegadores sin clipboard API
            const ta = document.createElement('textarea');
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            setCopiadoOk(true);
            setTimeout(() => setCopiadoOk(false), 2500);
        }
    };

    const handleShareWhatsApp = () => {
        const text = buildExportText();
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    };

    return (
        <div>
            <div className="page-header" style={{ marginBottom: 20 }}>
                <div>
                    <div className="page-title" style={{ fontSize: '1.75rem', fontWeight: 800 }}>Menú Semanal</div>
                    <div className="page-subtitle">Agenda Desayuno Bebé, Almuerzo Principal y Menú Bebé de forma independiente</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <button
                        className="btn-primary btn-sm"
                        style={{ borderRadius: '30px', padding: '9px 16px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}
                        onClick={openExportModal}
                    >
                        📤 Exportar menú
                    </button>
                    <div className="week-nav" style={{ background: '#FFF', padding: '6px 14px', borderRadius: '30px', boxShadow: '0 2px 10px rgba(0,0,0,0.06)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button className="btn-icon" onClick={() => setSemana(semana - 1)} title="Semana anterior">←</button>
                        <span className="week-label" style={{ fontWeight: 700, padding: '0 8px' }}>
                            {dias[0].toLocaleDateString()} - {dias[6].toLocaleDateString()}
                        </span>
                        <button className="btn-icon" onClick={() => setSemana(semana + 1)} title="Siguiente semana">→</button>
                        {semana !== 0 && (
                            <button
                                className="btn-secondary btn-sm"
                                style={{ marginLeft: 4, borderRadius: '20px', padding: '4px 10px', fontSize: '0.75rem' }}
                                onClick={() => setSemana(0)}
                            >
                                Hoy
                            </button>
                        )}
                    </div>
                </div>
            </div>

            <div className="page-body">
                <div className="menu-grid" style={{ gap: 12, background: 'transparent', border: 'none' }}>
                    {dias.map((day, idx) => {
                        const fechaStr = formatDateLocal(day);
                        const recetasDelDia = menu[fechaStr] || [];
                        const theme = dayColors[idx % 7];

                        const recetasDesayuno = recetasDelDia.filter(r => r.tipo === 'desayuno');
                        const recetasAlmuerzo = recetasDelDia.filter(r =>
                            r.tipo === 'almuerzo' || (!r.tipo && r.categoria_nombre !== 'Menú Bebé')
                        );
                        const recetasBebe = recetasDelDia.filter(r =>
                            r.tipo === 'bebe' || (!r.tipo && r.categoria_nombre === 'Menú Bebé')
                        );

                        return (
                            <div
                                key={fechaStr}
                                className="menu-day-col"
                                style={{
                                    background: theme.bg,
                                    border: `2px solid ${theme.border}`,
                                    borderRadius: '16px',
                                    overflow: 'hidden',
                                    boxShadow: '0 6px 18px rgba(0,0,0,0.06)',
                                    display: 'flex',
                                    flexDirection: 'column'
                                }}
                            >
                                {/* Encabezado del día */}
                                <div
                                    className="menu-day-header"
                                    style={{
                                        background: theme.headerBg,
                                        borderBottom: `2px solid ${theme.border}`,
                                        padding: '14px 10px',
                                        textAlign: 'center'
                                    }}
                                >
                                    <div
                                        className="menu-day-name"
                                        style={{
                                            color: theme.text,
                                            fontWeight: '900',
                                            fontSize: '0.95rem',
                                            textTransform: 'uppercase',
                                            letterSpacing: '0.06em'
                                        }}
                                    >
                                        {day.toLocaleDateString('es-ES', { weekday: 'long' })}
                                    </div>
                                    <div className="menu-day-date" style={{ color: theme.text, opacity: 0.8, fontWeight: '700', fontSize: '0.75rem', marginTop: 2 }}>
                                        {fechaStr}
                                    </div>
                                </div>

                                <div className="menu-day-content" style={{ padding: '12px', flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>

                                    {/* 1. DESAYUNO BEBÉ */}
                                    <div style={{
                                        background: '#EBF5FF',
                                        border: '2px dashed #42A5F5',
                                        borderRadius: '14px',
                                        padding: '10px'
                                    }}>
                                        <div style={{ fontSize: '0.72rem', fontWeight: '900', textTransform: 'uppercase', color: '#0D47A1', marginBottom: 8, letterSpacing: '0.04em' }}>
                                            🍼 DESAYUNO BEBÉ
                                        </div>

                                        {recetasDesayuno.length === 0 ? (
                                            <div
                                                onClick={() => openPicker(fechaStr, 'desayuno')}
                                                style={{ textAlign: 'center', background: '#FFF', borderRadius: '10px', overflow: 'hidden', border: '1.5px dashed #90CAF9', cursor: 'pointer', transition: 'transform 0.15s ease' }}
                                                onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.03)'; }}
                                                onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; }}
                                            >
                                                <div style={{ position: 'relative' }}>
                                                    <img
                                                        src={DEFAULT_BREAKFAST_IMAGE}
                                                        alt="Toca para elegir desayuno bebé"
                                                        style={{ height: '90px', width: '100%', objectFit: 'cover', display: 'block', opacity: 0.72, filter: 'brightness(0.88)' }}
                                                    />
                                                    <div style={{
                                                        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                        background: 'rgba(13, 71, 161, 0.25)',
                                                        color: '#FFF', fontWeight: 900, fontSize: '1.4rem'
                                                    }}>
                                                        ＋
                                                    </div>
                                                </div>
                                                <div style={{ padding: '7px', fontSize: '0.76rem', color: '#0D47A1', fontWeight: '800' }}>
                                                    🍼 Elegir desayuno bebé
                                                </div>
                                            </div>
                                        ) : (
                                            recetasDesayuno.map(item => (
                                                <div
                                                    key={item.id}
                                                    style={{
                                                        border: '1.5px solid #42A5F5',
                                                        background: '#F4FAFF',
                                                        borderRadius: '12px',
                                                        overflow: 'hidden',
                                                        boxShadow: '0 3px 10px rgba(33,150,243,0.12)'
                                                    }}
                                                >
                                                    <div
                                                        style={{ cursor: 'pointer' }}
                                                        onClick={() => openPicker(fechaStr, 'desayuno')}
                                                    >
                                                        <img
                                                            src={item.imagen || DEFAULT_BREAKFAST_IMAGE}
                                                            alt={item.receta_nombre}
                                                            style={{ height: '105px', width: '100%', objectFit: 'cover', display: 'block' }}
                                                            onError={(e) => {
                                                                e.target.onerror = null;
                                                                e.target.src = DEFAULT_BREAKFAST_IMAGE;
                                                            }}
                                                        />
                                                        <div style={{ padding: '8px 10px' }}>
                                                            <div style={{ fontWeight: '800', fontSize: '0.86rem', color: '#0D47A1', lineHeight: 1.3 }}>
                                                                🍼 {item.receta_nombre}
                                                            </div>
                                                            {renderRepeticionBadge(item)}
                                                        </div>
                                                    </div>
                                                    <button
                                                        className="btn-ghost btn-sm"
                                                        style={{ width: '100%', color: '#D32F2F', fontWeight: '700', padding: '5px', borderTop: '1px solid #DCEEFF', borderRadius: 0 }}
                                                        onClick={(e) => { e.stopPropagation(); setConfirmOpen(item.id); }}
                                                    >
                                                        🗑️ Quitar
                                                    </button>
                                                </div>
                                            ))
                                        )}
                                    </div>

                                    {/* 2. ALMUERZO / MENÚ PRINCIPAL */}
                                    <div>
                                        <div style={{ fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase', color: theme.text, marginBottom: 8, letterSpacing: '0.05em' }}>
                                            🍴 ALMUERZO / PRINCIPAL
                                        </div>

                                        {recetasAlmuerzo.length === 0 ? (
                                            <div
                                                onClick={() => openPicker(fechaStr, 'almuerzo')}
                                                style={{
                                                    border: `2px dashed ${theme.border}`,
                                                    background: '#FFFFFF',
                                                    borderRadius: '14px',
                                                    overflow: 'hidden',
                                                    boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                                                    textAlign: 'center',
                                                    cursor: 'pointer',
                                                    transition: 'transform 0.15s ease, box-shadow 0.15s ease'
                                                }}
                                                onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.03)'; e.currentTarget.style.boxShadow = '0 6px 20px rgba(0,0,0,0.12)'; }}
                                                onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.04)'; }}
                                            >
                                                <div style={{ position: 'relative' }}>
                                                    <img
                                                        src={DEFAULT_FOOD_IMAGE}
                                                        alt="Haz clic para elegir almuerzo"
                                                        style={{ height: '120px', width: '100%', objectFit: 'cover', display: 'block', opacity: 0.7, filter: 'brightness(0.85)' }}
                                                    />
                                                    <div style={{
                                                        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                        background: 'rgba(0,0,0,0.3)',
                                                        color: '#FFF', fontWeight: 900, fontSize: '1.6rem'
                                                    }}>
                                                        ＋
                                                    </div>
                                                </div>
                                                <div style={{ padding: '9px', fontSize: '0.8rem', fontWeight: 800, color: theme.text }}>
                                                    👆 Elegir almuerzo
                                                </div>
                                            </div>
                                        ) : (
                                            recetasAlmuerzo.map(item => (
                                                <div
                                                    key={item.id}
                                                    style={{
                                                        border: `1.5px solid ${theme.border}`,
                                                        background: '#FFFFFF',
                                                        borderRadius: '14px',
                                                        overflow: 'hidden',
                                                        boxShadow: '0 4px 14px rgba(0,0,0,0.07)'
                                                    }}
                                                >
                                                    <div
                                                        style={{ cursor: 'pointer' }}
                                                        onClick={() => openPicker(fechaStr, 'almuerzo')}
                                                    >
                                                        <img
                                                            src={item.imagen || DEFAULT_FOOD_IMAGE}
                                                            alt={item.receta_nombre}
                                                            style={{ height: '120px', width: '100%', objectFit: 'cover', display: 'block' }}
                                                            onError={(e) => {
                                                                e.target.onerror = null;
                                                                e.target.src = DEFAULT_FOOD_IMAGE;
                                                            }}
                                                        />

                                                        <div style={{ padding: '10px 12px' }}>
                                                            {item.categoria_nombre && (
                                                                <span style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', background: theme.pill, color: theme.text, padding: '2px 8px', borderRadius: '10px', display: 'inline-block', marginBottom: 4 }}>
                                                                    {item.categoria_nombre}
                                                                </span>
                                                            )}
                                                            <div style={{ fontWeight: '800', fontSize: '0.92rem', color: '#1A1714', lineHeight: 1.3 }}>
                                                                {item.receta_nombre}
                                                            </div>
                                                            {renderRepeticionBadge(item)}
                                                        </div>
                                                    </div>

                                                    <button
                                                        className="btn-ghost btn-sm"
                                                        style={{ width: '100%', color: '#D32F2F', fontWeight: '700', padding: '6px', borderTop: '1px solid #F0F0F0', borderRadius: 0 }}
                                                        onClick={(e) => { e.stopPropagation(); setConfirmOpen(item.id); }}
                                                    >
                                                        🗑️ Quitar
                                                    </button>
                                                </div>
                                            ))
                                        )}
                                    </div>

                                    {/* 3. SECCIÓN MENÚ BEBÉ */}
                                    <div style={{
                                        background: '#EBF5FF',
                                        border: '2px dashed #42A5F5',
                                        borderRadius: '14px',
                                        padding: '10px',
                                        marginTop: 'auto'
                                    }}>
                                        <div style={{ fontSize: '0.72rem', fontWeight: '900', textTransform: 'uppercase', color: '#0D47A1', marginBottom: 8, letterSpacing: '0.04em' }}>
                                            👶 MENÚ BEBÉ
                                        </div>

                                        {recetasBebe.length === 0 ? (
                                            <div
                                                onClick={() => openPicker(fechaStr, 'bebe')}
                                                style={{ textAlign: 'center', background: '#FFF', borderRadius: '10px', overflow: 'hidden', border: '1.5px dashed #90CAF9', cursor: 'pointer', transition: 'transform 0.15s ease' }}
                                                onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.03)'; }}
                                                onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; }}
                                            >
                                                <div style={{ position: 'relative' }}>
                                                    <img
                                                        src={DEFAULT_BABY_IMAGE}
                                                        alt="Toca para elegir menú bebé"
                                                        style={{ height: '85px', width: '100%', objectFit: 'cover', display: 'block', opacity: 0.7, filter: 'brightness(0.85)' }}
                                                    />
                                                    <div style={{
                                                        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                        background: 'rgba(0,0,0,0.25)',
                                                        color: '#FFF', fontWeight: 900, fontSize: '1.4rem'
                                                    }}>
                                                        ＋
                                                    </div>
                                                </div>
                                                <div style={{ padding: '6px', fontSize: '0.75rem', color: '#0D47A1', fontWeight: '800' }}>
                                                    👆 Elegir menú bebé
                                                </div>
                                            </div>
                                        ) : (
                                            recetasBebe.map(item => (
                                                <div
                                                    key={item.id}
                                                    style={{
                                                        border: '1.5px solid #90CAF9',
                                                        background: '#FFFFFF',
                                                        borderRadius: '12px',
                                                        overflow: 'hidden',
                                                        boxShadow: '0 3px 10px rgba(0,0,0,0.06)'
                                                    }}
                                                >
                                                    <div
                                                        style={{ cursor: 'pointer' }}
                                                        onClick={() => openPicker(fechaStr, 'bebe')}
                                                    >
                                                        <img
                                                            src={item.imagen || DEFAULT_BABY_IMAGE}
                                                            alt={item.receta_nombre}
                                                            style={{ height: '100px', width: '100%', objectFit: 'cover', display: 'block' }}
                                                            onError={(e) => {
                                                                e.target.onerror = null;
                                                                e.target.src = DEFAULT_BABY_IMAGE;
                                                            }}
                                                        />

                                                        <div style={{ padding: '8px 10px' }}>
                                                            <div style={{ fontWeight: '800', fontSize: '0.85rem', color: '#0D47A1', lineHeight: 1.3 }}>
                                                                🍼 {item.receta_nombre}
                                                            </div>
                                                            {renderRepeticionBadge(item)}
                                                        </div>
                                                    </div>

                                                    <button
                                                        className="btn-ghost btn-sm"
                                                        style={{ width: '100%', color: '#D32F2F', fontWeight: '700', padding: '5px', borderTop: '1px solid #F0F0F0', borderRadius: 0 }}
                                                        onClick={(e) => { e.stopPropagation(); setConfirmOpen(item.id); }}
                                                    >
                                                        🗑️ Quitar
                                                    </button>
                                                </div>
                                            ))
                                        )}
                                    </div>

                                    {recetasDelDia.length > 0 && (
                                        <button
                                            className="btn-danger btn-sm"
                                            style={{ width: '100%', marginTop: 4, padding: '6px', borderRadius: '8px' }}
                                            onClick={() => setClearDate(fechaStr)}
                                        >
                                            Limpiar día completo
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            <Modal
                isOpen={modalOpen}
                onClose={() => { setModalOpen(false); setRecetaAlerta(null); }}
                title={`Elegir ${TIPO_LABELS[selectedTipo] || 'Receta'} - ${selectedDate}`}
                noFooter
            >
                <Recetas
                    onSelectReceta={handleAddReceta}
                    seleccionModo={true}
                    soloBebe={selectedTipo === 'desayuno' || selectedTipo === 'bebe'}
                    historialUso={historialUso}
                />
            </Modal>

            {/* Alerta de variedad: muestra cuándo fue la última vez que comió esa receta y los días de diferencia */}
            {recetaAlerta && (
                <div className="modal-overlay" style={{ zIndex: 1200 }} onClick={() => setRecetaAlerta(null)}>
                    <div
                        className="modal confirm-dialog"
                        style={{ maxWidth: 440, borderRadius: 18, overflow: 'hidden' }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div
                            className="modal-header"
                            style={{
                                background: recetaAlerta.uso.dias_diferencia <= 7 ? '#FFF3E0' : '#EBF5FF',
                                borderBottom: `2px solid ${recetaAlerta.uso.dias_diferencia <= 7 ? '#FFB74D' : '#64B5F6'}`
                            }}
                        >
                            <div
                                className="modal-title"
                                style={{ color: recetaAlerta.uso.dias_diferencia <= 7 ? '#E65100' : '#0D47A1', fontWeight: 900 }}
                            >
                                {recetaAlerta.uso.dias_diferencia <= 7 ? '⚠️ Receta usada recientemente' : '📅 Historial de esta receta'}
                            </div>
                        </div>
                        <div className="modal-body" style={{ padding: '18px 20px', textAlign: 'center' }}>
                            <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#1A1714', marginBottom: 10 }}>
                                {recetaAlerta.uso.direccion === 'mismo_dia'
                                    ? `Ya agendaste "${recetaAlerta.receta.nombre}" para este mismo día`
                                    : recetaAlerta.uso.direccion === 'antes'
                                        ? `Hace ${recetaAlerta.uso.dias_diferencia} ${recetaAlerta.uso.dias_diferencia === 1 ? 'día' : 'días'} comió "${recetaAlerta.receta.nombre}"`
                                        : `"${recetaAlerta.receta.nombre}" ya está agendado en ${recetaAlerta.uso.dias_diferencia} ${recetaAlerta.uso.dias_diferencia === 1 ? 'día' : 'días'}`}
                            </div>
                            <div style={{
                                background: '#F8F9FA',
                                border: '1px solid var(--border)',
                                borderRadius: 12,
                                padding: '10px 14px',
                                fontSize: '0.88rem',
                                color: '#444',
                                lineHeight: 1.5
                            }}>
                                <div>
                                    <strong>🗓️ Fecha:</strong> {formatFechaLarga(recetaAlerta.uso.ultima_fecha)}
                                </div>
                                <div>
                                    <strong>🍽️ Tiempo:</strong> {TIPO_LABELS[recetaAlerta.uso.tipo] || recetaAlerta.uso.tipo}
                                </div>
                            </div>
                        </div>
                        <div className="modal-footer" style={{ display: 'flex', gap: 10, justifyContent: 'center', padding: '12px 18px 18px' }}>
                            <button
                                className="btn-secondary"
                                onClick={() => setRecetaAlerta(null)}
                            >
                                🔄 Elegir otra
                            </button>
                            <button
                                className="btn-primary"
                                onClick={() => confirmarGuardarReceta(recetaAlerta.receta)}
                            >
                                ✅ Agregar igual
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <Modal
                isOpen={exportOpen}
                onClose={() => setExportOpen(false)}
                title="📤 Exportar Menú para Enviar"
                noFooter
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className={exportScope === 'semana' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                            onClick={() => loadExportData('semana')}
                        >
                            📅 Esta semana
                        </button>
                        <button
                            type="button"
                            className={exportScope === 'mes' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                            onClick={() => loadExportData('mes')}
                        >
                            📆 Todo el mes
                        </button>
                    </div>

                    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: '0.84rem', fontWeight: 700, color: '#444' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                            <input
                                type="checkbox"
                                checked={exportIncluirDesayuno}
                                onChange={e => setExportIncluirDesayuno(e.target.checked)}
                            />
                            Incluir Desayuno Bebé
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                            <input
                                type="checkbox"
                                checked={exportIncluirBebe}
                                onChange={e => setExportIncluirBebe(e.target.checked)}
                            />
                            Incluir Menú Bebé
                        </label>
                    </div>

                    {exportLoading ? (
                        <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-3)' }}>Cargando menú del mes...</div>
                    ) : (
                        <textarea
                            className="textarea"
                            readOnly
                            value={buildExportText()}
                            style={{
                                minHeight: 210,
                                fontFamily: 'inherit',
                                fontSize: '0.9rem',
                                lineHeight: 1.55,
                                background: '#FAFAFA',
                                color: '#1A1714'
                            }}
                        />
                    )}

                    <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={handleCopyExport}
                        >
                            {copiadoOk ? '✅ ¡Copiado!' : '📋 Copiar mensaje'}
                        </button>
                        <button
                            type="button"
                            className="btn-primary"
                            style={{ background: '#25D366', borderColor: '#25D366', color: '#FFF' }}
                            onClick={handleShareWhatsApp}
                        >
                            💬 Enviar por WhatsApp
                        </button>
                    </div>
                </div>
            </Modal>

            <ConfirmDialog
                isOpen={confirmOpen !== null}
                onClose={() => setConfirmOpen(null)}
                onConfirm={() => handleRemove(confirmOpen)}
                title="Quitar receta"
                message="¿Eliminar esta receta del menú?"
            />
            <ConfirmDialog
                isOpen={clearDate !== null}
                onClose={() => setClearDate(null)}
                onConfirm={() => handleClearDay(clearDate)}
                title="Limpiar día"
                message="¿Eliminar todas las recetas de este día?"
            />
        </div>
    );
}
