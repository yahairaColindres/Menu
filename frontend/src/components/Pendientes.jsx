import React, { useState, useEffect } from 'react';
import {
    getPendientes,
    createPendiente,
    updatePendiente,
    togglePendiente,
    deletePendiente,
    clearPendientesCompletados
} from '../services/api';
import Modal from './Modal';
import ConfirmDialog from './ConfirmDialog';

const CATEGORIAS_PENDIENTES = [
    { nombre: 'General', icon: '📝', bg: '#F3E5F5', color: '#6A1B9A', border: '#CE93D8' },
    { nombre: 'Bebé', icon: '🍼', bg: '#EBF5FF', color: '#0D47A1', border: '#64B5F6' },
    { nombre: 'Hogar', icon: '🏠', bg: '#E8F5E9', color: '#2E7D32', border: '#81C784' },
    { nombre: 'Compras', icon: '🛒', bg: '#FFF3E0', color: '#E65100', border: '#FFB74D' },
    { nombre: 'Urgente', icon: '⚡', bg: '#FFEBEE', color: '#C62828', border: '#EF9A9A' }
];

const getCatStyle = (nombre) =>
    CATEGORIAS_PENDIENTES.find(c => c.nombre === nombre) || CATEGORIAS_PENDIENTES[0];

export default function Pendientes() {
    const [items, setItems] = useState([]);
    const [titulo, setTitulo] = useState('');
    const [nota, setNota] = useState('');
    const [categoria, setCategoria] = useState('General');
    const [filterEstado, setFilterEstado] = useState('pendientes'); // pendientes | completados | todos
    const [filterCat, setFilterCat] = useState('Todas');
    const [search, setSearch] = useState('');
    const [editing, setEditing] = useState(null);
    const [editForm, setEditForm] = useState({ titulo: '', nota: '', categoria: 'General', completado: 0 });
    const [confirmDeleteId, setConfirmDeleteId] = useState(null);
    const [confirmClear, setConfirmClear] = useState(false);

    const load = async () => {
        try {
            const { data } = await getPendientes();
            setItems(data || []);
        } catch (e) {
            console.error('Error cargando pendientes:', e);
        }
    };

    useEffect(() => { load(); }, []);

    const handleQuickAdd = async (e) => {
        e.preventDefault();
        if (!titulo.trim()) return;
        try {
            await createPendiente({ titulo: titulo.trim(), nota: nota.trim(), categoria });
            setTitulo('');
            setNota('');
            load();
        } catch (err) {
            console.error('Error agregando pendiente:', err);
        }
    };

    const handleToggle = async (item) => {
        setItems(prev => prev.map(i => i.id === item.id ? { ...i, completado: i.completado ? 0 : 1 } : i));
        try {
            await togglePendiente(item.id);
            load();
        } catch {
            load();
        }
    };

    const openEdit = (item) => {
        setEditing(item);
        setEditForm({
            titulo: item.titulo || '',
            nota: item.nota || '',
            categoria: item.categoria || 'General',
            completado: item.completado ? 1 : 0
        });
    };

    const handleSaveEdit = async () => {
        if (!editForm.titulo.trim() || !editing) return;
        await updatePendiente(editing.id, editForm);
        setEditing(null);
        load();
    };

    const handleDelete = async (id) => {
        if (!id) return;
        await deletePendiente(id);
        setConfirmDeleteId(null);
        load();
    };

    const handleClearCompletados = async () => {
        await clearPendientesCompletados();
        setConfirmClear(false);
        load();
    };

    const totalPendientes = items.filter(i => !i.completado).length;
    const totalCompletados = items.filter(i => i.completado).length;

    const filtered = items.filter(item => {
        if (filterEstado === 'pendientes' && item.completado) return false;
        if (filterEstado === 'completados' && !item.completado) return false;
        if (filterCat !== 'Todas' && item.categoria !== filterCat) return false;
        if (search.trim()) {
            const q = search.toLowerCase();
            const matchTitulo = (item.titulo || '').toLowerCase().includes(q);
            const matchNota = (item.nota || '').toLowerCase().includes(q);
            if (!matchTitulo && !matchNota) return false;
        }
        return true;
    });

    return (
        <div>
            <div className="page-header" style={{ marginBottom: 18 }}>
                <div>
                    <div className="page-title" style={{ fontSize: '1.75rem', fontWeight: 800 }}>📝 Pendientes</div>
                    <div className="page-subtitle">Anotaciones rápidas de cosas por hacer o comprar (iluminación, ropa del bebé, hogar...)</div>
                </div>
                {totalCompletados > 0 && (
                    <button className="btn-secondary btn-sm" onClick={() => setConfirmClear(true)}>
                        🧹 Limpiar completados ({totalCompletados})
                    </button>
                )}
            </div>

            <div className="page-body">
                {/* Formulario de agregado rápido */}
                <form
                    onSubmit={handleQuickAdd}
                    className="card"
                    style={{
                        padding: 16,
                        marginBottom: 20,
                        borderRadius: 16,
                        border: '1.5px solid var(--border)',
                        background: '#FFFFFF',
                        boxShadow: '0 4px 14px rgba(0,0,0,0.05)'
                    }}
                >
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                        <input
                            className="input"
                            style={{ flex: '1 1 260px', fontWeight: 600 }}
                            placeholder="Escribe un pendiente (ej: Comprar iluminación, Ordenar ropa del bebé...)"
                            value={titulo}
                            onChange={e => setTitulo(e.target.value)}
                        />
                        <select
                            className="select"
                            style={{ width: 155 }}
                            value={categoria}
                            onChange={e => setCategoria(e.target.value)}
                        >
                            {CATEGORIAS_PENDIENTES.map(c => (
                                <option key={c.nombre} value={c.nombre}>{c.icon} {c.nombre}</option>
                            ))}
                        </select>
                        <button type="submit" className="btn-primary" style={{ whiteSpace: 'nowrap' }}>
                            ＋ Agregar
                        </button>
                    </div>
                    <input
                        className="input"
                        style={{ fontSize: '0.88rem' }}
                        placeholder="Nota adicional (opcional: dónde comprar, detalles, medidas...)"
                        value={nota}
                        onChange={e => setNota(e.target.value)}
                    />
                </form>

                {/* Filtros por estado y búsqueda */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                            className={filterEstado === 'pendientes' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                            onClick={() => setFilterEstado('pendientes')}
                        >
                            ⏳ Pendientes ({totalPendientes})
                        </button>
                        <button
                            className={filterEstado === 'completados' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                            onClick={() => setFilterEstado('completados')}
                        >
                            ✅ Completados ({totalCompletados})
                        </button>
                        <button
                            className={filterEstado === 'todos' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                            onClick={() => setFilterEstado('todos')}
                        >
                            📋 Todos ({items.length})
                        </button>
                    </div>

                    <div className="search-wrap" style={{ minWidth: 220, flex: '0 1 280px' }}>
                        <span className="search-icon">🔍</span>
                        <input
                            className="input"
                            placeholder="Buscar pendiente..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                    </div>
                </div>

                {/* Chips de categoría */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 18 }}>
                    <button
                        type="button"
                        onClick={() => setFilterCat('Todas')}
                        style={{
                            padding: '5px 12px',
                            borderRadius: 20,
                            border: filterCat === 'Todas' ? '1.5px solid #1A1714' : '1px solid var(--border)',
                            background: filterCat === 'Todas' ? '#1A1714' : '#FFF',
                            color: filterCat === 'Todas' ? '#FFF' : 'var(--text-2)',
                            fontWeight: 700,
                            fontSize: '0.78rem',
                            cursor: 'pointer'
                        }}
                    >
                        Todas
                    </button>
                    {CATEGORIAS_PENDIENTES.map(cat => {
                        const active = filterCat === cat.nombre;
                        return (
                            <button
                                key={cat.nombre}
                                type="button"
                                onClick={() => setFilterCat(cat.nombre)}
                                style={{
                                    padding: '5px 12px',
                                    borderRadius: 20,
                                    border: `1.5px solid ${active ? cat.color : cat.border}`,
                                    background: active ? cat.color : cat.bg,
                                    color: active ? '#FFF' : cat.color,
                                    fontWeight: 700,
                                    fontSize: '0.78rem',
                                    cursor: 'pointer'
                                }}
                            >
                                {cat.icon} {cat.nombre}
                            </button>
                        );
                    })}
                </div>

                {/* Lista de pendientes */}
                {filtered.length === 0 ? (
                    <div className="card" style={{ padding: 36, textAlign: 'center', borderRadius: 16 }}>
                        <div style={{ fontSize: '2.2rem', marginBottom: 8 }}>📝</div>
                        <div style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: 4 }}>
                            {items.length === 0 ? 'Aún no tienes pendientes anotados' : 'No hay pendientes en este filtro'}
                        </div>
                        <div className="page-subtitle">
                            Agrega arriba cosas como "Comprar iluminación" o "Ordenar ropa del bebé"
                        </div>
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {filtered.map(item => {
                            const cat = getCatStyle(item.categoria);
                            const done = !!item.completado;
                            return (
                                <div
                                    key={item.id}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'flex-start',
                                        gap: 12,
                                        padding: '14px 16px',
                                        borderRadius: 14,
                                        background: done ? '#F8F9FA' : (item.categoria === 'Bebé' ? '#F4FAFF' : '#FFFFFF'),
                                        border: `1.5px solid ${done ? '#E0E0E0' : cat.border}`,
                                        boxShadow: done ? 'none' : '0 3px 10px rgba(0,0,0,0.05)',
                                        opacity: done ? 0.72 : 1,
                                        transition: 'all 0.15s ease'
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={done}
                                        onChange={() => handleToggle(item)}
                                        style={{
                                            width: 22,
                                            height: 22,
                                            marginTop: 2,
                                            cursor: 'pointer',
                                            accentColor: cat.color,
                                            flexShrink: 0
                                        }}
                                    />

                                    <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => handleToggle(item)}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                                            <span style={{
                                                fontSize: '0.7rem',
                                                fontWeight: 800,
                                                padding: '2px 9px',
                                                borderRadius: 12,
                                                background: cat.bg,
                                                color: cat.color,
                                                border: `1px solid ${cat.border}`
                                            }}>
                                                {cat.icon} {cat.nombre}
                                            </span>
                                            <span style={{
                                                fontWeight: 800,
                                                fontSize: '0.98rem',
                                                color: done ? '#757575' : '#1A1714',
                                                textDecoration: done ? 'line-through' : 'none'
                                            }}>
                                                {item.titulo}
                                            </span>
                                        </div>
                                        {item.nota && (
                                            <div style={{
                                                fontSize: '0.84rem',
                                                color: '#555',
                                                textDecoration: done ? 'line-through' : 'none',
                                                whiteSpace: 'pre-line'
                                            }}>
                                                {item.nota}
                                            </div>
                                        )}
                                    </div>

                                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                                        <button
                                            className="btn-secondary btn-sm"
                                            onClick={() => openEdit(item)}
                                            title="Editar"
                                        >
                                            ✏️
                                        </button>
                                        <button
                                            className="btn-danger btn-sm"
                                            onClick={() => setConfirmDeleteId(item.id)}
                                            title="Eliminar"
                                        >
                                            🗑️
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <Modal
                isOpen={editing !== null}
                onClose={() => setEditing(null)}
                title="✏️ Editar pendiente"
                onConfirm={handleSaveEdit}
            >
                <div className="form-group" style={{ marginBottom: 14 }}>
                    <label className="form-label">Pendiente</label>
                    <input
                        className="input"
                        value={editForm.titulo}
                        onChange={e => setEditForm({ ...editForm, titulo: e.target.value })}
                    />
                </div>
                <div className="form-group" style={{ marginBottom: 14 }}>
                    <label className="form-label">Categoría</label>
                    <select
                        className="select"
                        value={editForm.categoria}
                        onChange={e => setEditForm({ ...editForm, categoria: e.target.value })}
                    >
                        {CATEGORIAS_PENDIENTES.map(c => (
                            <option key={c.nombre} value={c.nombre}>{c.icon} {c.nombre}</option>
                        ))}
                    </select>
                </div>
                <div className="form-group">
                    <label className="form-label">Nota / Detalle</label>
                    <textarea
                        className="textarea"
                        value={editForm.nota}
                        onChange={e => setEditForm({ ...editForm, nota: e.target.value })}
                    />
                </div>
            </Modal>

            <ConfirmDialog
                isOpen={confirmDeleteId !== null}
                onClose={() => setConfirmDeleteId(null)}
                onConfirm={() => handleDelete(confirmDeleteId)}
                title="Eliminar pendiente"
                message="¿Eliminar esta anotación de pendientes?"
            />
            <ConfirmDialog
                isOpen={confirmClear}
                onClose={() => setConfirmClear(false)}
                onConfirm={handleClearCompletados}
                title="Limpiar completados"
                message="¿Eliminar todos los pendientes ya completados?"
            />
        </div>
    );
}
