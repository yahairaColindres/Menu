import axios from 'axios';

// En producción (mismo host o variable de entorno) usa '/api', en local usa 'http://localhost:7001/api'
const baseURL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:7001/api');

const API = axios.create({
    baseURL,
});

// Caché en memoria para abrir el selector de recetas al instante (se limpia al crear/editar/borrar)
let recetasCache = null;
let recetasPromise = null;
let categoriasCache = null;
let categoriasPromise = null;

export const invalidateRecetasCache = () => { recetasCache = null; recetasPromise = null; };
export const invalidateCategoriasCache = () => { categoriasCache = null; categoriasPromise = null; };

// Categorías
export const getCategorias = async (force = false) => {
    if (!force && categoriasCache) return { data: categoriasCache };
    if (!force && categoriasPromise) return categoriasPromise;
    categoriasPromise = API.get('/categorias').then(res => {
        categoriasCache = res.data;
        categoriasPromise = null;
        return res;
    }).catch(err => {
        categoriasPromise = null;
        throw err;
    });
    return categoriasPromise;
};
export const createCategoria = async (data) => {
    const res = await API.post('/categorias', data);
    invalidateCategoriasCache();
    return res;
};
export const updateCategoria = async (id, data) => {
    const res = await API.put(`/categorias/${id}`, data);
    invalidateCategoriasCache();
    return res;
};
export const deleteCategoria = async (id) => {
    const res = await API.delete(`/categorias/${id}`);
    invalidateCategoriasCache();
    return res;
};

// Recetas
export const getRecetas = async (force = false) => {
    if (!force && recetasCache) return { data: recetasCache };
    if (!force && recetasPromise) return recetasPromise;
    recetasPromise = API.get('/recetas').then(res => {
        recetasCache = res.data;
        recetasPromise = null;
        return res;
    }).catch(err => {
        recetasPromise = null;
        throw err;
    });
    return recetasPromise;
};
export const createReceta = async (data) => {
    const res = await API.post('/recetas', data);
    invalidateRecetasCache();
    return res;
};
export const updateReceta = async (id, data) => {
    const res = await API.put(`/recetas/${id}`, data);
    invalidateRecetasCache();
    return res;
};
export const deleteReceta = async (id) => {
    const res = await API.delete(`/recetas/${id}`);
    invalidateRecetasCache();
    return res;
};

// Menú Semanal / Diario
export const getMenuDiario = (start, end) => {
    if (start && typeof start === 'object') {
        return API.get(`/menu-diario?start=${start.start}&end=${start.end}`);
    }
    return API.get(`/menu-diario?start=${start}&end=${end}`);
};
export const setMenuDiario = (data) => API.post('/menu-diario', data);
export const getMenuHistorial = (fecha) => API.get(`/menu-diario/historial?fecha=${fecha || ''}`);
export const deleteMenuDiario = (id) => API.delete(`/menu-diario/${id}`);
export const clearMenuDay = (fecha) => API.delete(`/menu-diario/day/${fecha}`);

// Lista de Compras
export const getListaCompras = () => API.get('/lista-compras');

// Exportaciones con nombres compatibles
export const createListaItem = (data) => API.post('/lista-compras', data);
export const updateListaItem = (id, data) => API.put(`/lista-compras/${id}`, data);
export const deleteListaItem = (id) => API.delete(`/lista-compras/${id}`);

export const createItemCompra = (data) => API.post('/lista-compras', data);
export const updateItemCompra = (id, data) => API.put(`/lista-compras/${id}`, data);
export const deleteItemCompra = (id) => API.delete(`/lista-compras/${id}`);

export const updateItemEstado = (id, estado) => API.patch(`/lista-compras/${id}/estado`, { estado });
export const toggleListaItem = (id) => API.patch(`/lista-compras/${id}/toggle`);
export const toggleNecesario = (id) => API.patch(`/lista-compras/${id}/necesario`);
export const clearComprados = () => API.delete('/lista-compras/clear-comprados');
export const addIngredientes = (data) => API.post('/lista-compras/add-ingredientes', data);
export const useIngredientes = (data) => API.post('/lista-compras/use-ingredientes', data);

// Pendientes / Anotaciones
export const getPendientes = () => API.get('/pendientes');
export const createPendiente = (data) => API.post('/pendientes', data);
export const updatePendiente = (id, data) => API.put(`/pendientes/${id}`, data);
export const togglePendiente = (id) => API.patch(`/pendientes/${id}/toggle`);
export const deletePendiente = (id) => API.delete(`/pendientes/${id}`);
export const clearPendientesCompletados = () => API.delete('/pendientes/clear-completados');

export default API;