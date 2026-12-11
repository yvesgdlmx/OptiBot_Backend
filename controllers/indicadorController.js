import { Op, col, fn, literal } from 'sequelize'
import db from '../config/db.js'
import { leerConfiguracion } from '../config/entorno.js'
import Usuario from '../models/Usuario.js'
import Conversacion from '../models/Conversacion.js'
import EventoAtencion from '../models/EventoAtencion.js'
import Mensaje from '../models/Mensaje.js'
import { validarId } from '../helpers/erroresHttp.js'
import {
    obtenerPeriodoIndicadores,
    presentarIndicadores,
    completarActividadDiaria,
} from '../helpers/indicadores.js'

export const obtenerIndicadores = async (req, res) => {
    try {
        const { mes, desde, hasta, usuarioId } = req.query
        const periodo = obtenerPeriodoIndicadores({ mes, desde, hasta })
        if (usuarioId !== undefined && usuarioId !== '') {
            validarId(usuarioId)
        }
        const filtroUsuario = usuarioId || null
        const configuracion = leerConfiguracion()
        const base = {
            numero_empresa_id: configuracion.idNumeroTelefono || '',
            eliminado_en: null,
        }
        const resultado = await db.transaction(async (transaccion) => {
            const opciones = { transaction: transaccion }
            const usuarios = await Usuario.findAll({
                attributes: ['id', 'nombre', 'rol', 'activo'],
                where: {
                    rol: { [Op.in]: ['admin', 'reclutador'] },
                },
                order: [
                    ['nombre', 'ASC'],
                    ['id', 'ASC'],
                ],
                ...opciones,
            })
            if (filtroUsuario && !usuarios.some((fila) => String(fila.id) === filtroUsuario)) {
                return null
            }
            const incluirConversacion = () => [
                { model: Conversacion, as: 'conversacion', attributes: [], where: base },
            ]
            // Expresiones fijas, sin interpolar parametros recibidos del cliente.
            const atributos = [
                [
                    literal(
                        "COUNT(DISTINCT CASE WHEN accion = 'respuesta' THEN conversacion_id END)",
                    ),
                    'atendidas',
                ],
                [literal("COALESCE(SUM(accion = 'resolver'), 0)"), 'cierres'],
                [literal("COALESCE(SUM(accion = 'respuesta'), 0)"), 'mensajes_enviados'],
                [fn('COUNT', col('primera_respuesta_segundos')), 'muestras'],
                [fn('SUM', col('primera_respuesta_segundos')), 'segundos'],
            ]
            const condicion = {
                creado_en: { [Op.gte]: periodo.inicio, [Op.lt]: periodo.fin },
                usuario_id: filtroUsuario || { [Op.ne]: null },
            }
            const porUsuario = await EventoAtencion.findAll({
                attributes: ['usuario_id', ...atributos],
                include: incluirConversacion(),
                where: condicion,
                group: ['eventos_atencion.usuario_id'],
                raw: true,
                ...opciones,
            })
            const totales = await EventoAtencion.findAll({
                attributes: atributos,
                include: incluirConversacion(),
                where: condicion,
                raw: true,
                ...opciones,
            })
            const pendientes = await Conversacion.findAll({
                attributes: ['usuario_id', [fn('COUNT', col('id')), 'cantidad']],
                where: {
                    ...base,
                    estado: 'humano',
                    usuario_id: filtroUsuario || { [Op.ne]: null },
                },
                group: ['usuario_id'],
                raw: true,
                ...opciones,
            })
            const fechaLocal = fn(
                'DATE',
                fn('CONVERT_TZ', col('eventos_atencion.creado_en'), '+00:00', '-06:00'),
            )
            const actividadDiaria = await EventoAtencion.findAll({
                attributes: [
                    [fechaLocal, 'fecha'],
                    [literal('COUNT(DISTINCT conversacion_id)'), 'cantidad'],
                ],
                include: incluirConversacion(),
                where: { ...condicion, accion: 'respuesta' },
                group: [fechaLocal],
                raw: true,
                ...opciones,
            })
            const fechaBot = fn(
                'DATE',
                fn('CONVERT_TZ', col('mensajes.creado_en'), '+00:00', '-06:00'),
            )
            const actividadDiariaBot = await Mensaje.findAll({
                attributes: [
                    [fechaBot, 'fecha'],
                    [fn('COUNT', fn('DISTINCT', col('mensajes.conversacion_id'))), 'cantidad'],
                ],
                include: incluirConversacion(),
                where: {
                    creado_en: { [Op.gte]: periodo.inicio, [Op.lt]: periodo.fin },
                    direccion: 'saliente',
                    usuario_id: null,
                    procesamiento: 'aceptado',
                    estado_entrega: { [Op.or]: [{ [Op.is]: null }, { [Op.ne]: 'fallido' }] },
                },
                group: [fechaBot],
                raw: true,
                ...opciones,
            })
            const datos = new Map(porUsuario.map((fila) => [String(fila.usuario_id), fila]))
            const cargas = new Map(
                pendientes.map((fila) => [String(fila.usuario_id), Number(fila.cantidad)]),
            )
            const filas = usuarios
                .filter((fila) => !filtroUsuario || String(fila.id) === filtroUsuario)
                .map((fila) => ({
                    id: String(fila.id),
                    nombre: fila.nombre,
                    rol: fila.rol,
                    activo: fila.activo,
                    ...presentarIndicadores(
                        datos.get(String(fila.id)),
                        cargas.get(String(fila.id)) || 0,
                    ),
                }))
            return {
                mes: periodo.mes || null,
                desde: periodo.desde,
                hasta: periodo.hasta,
                zonaHoraria: 'America/Mexico_City',
                generadoEn: new Date(),
                resumen: presentarIndicadores(
                    totales[0],
                    filas.reduce((suma, fila) => suma + fila.pendientes, 0),
                ),
                equipo: filas,
                actividadDiaria: completarActividadDiaria(periodo, actividadDiaria),
                actividadDiariaBot: completarActividadDiaria(periodo, actividadDiariaBot),
                usuarios: usuarios.map((fila) => ({ id: String(fila.id), nombre: fila.nombre })),
                simulacion: configuracion.modo === 'mock',
            }
        })
        if (!resultado) {
            return res.status(404).json({ msg: 'Usuario no encontrado' })
        }
        return res.json(resultado)
    } catch (error) {
        if (error.publico && error.status === 400) {
            return res.status(400).json({ msg: error.message })
        }
        console.error('No se pudieron obtener los indicadores de atencion')
        return res.status(500).json({ msg: 'No se pudieron obtener los indicadores' })
    }
}
