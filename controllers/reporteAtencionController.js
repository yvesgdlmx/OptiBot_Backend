import { Op, fn, col, literal, where } from 'sequelize'
import db from '../config/db.js'
import Usuario from '../models/Usuario.js'
import Vacante from '../models/Vacante.js'
import Contacto from '../models/Contacto.js'
import Conversacion from '../models/Conversacion.js'
import SesionReclutamiento from '../models/SesionReclutamiento.js'
import Postulacion from '../models/Postulacion.js'
import EventoAtencion from '../models/EventoAtencion.js'
import { leerConfiguracion } from '../config/entorno.js'
import { validarId, errorHttp } from '../helpers/erroresHttp.js'
import { obtenerPeriodoIndicadores } from '../helpers/indicadores.js'
import { condicionVisibilidadConversaciones } from '../helpers/accesoConversaciones.js'
import { generarExcelReporte } from '../helpers/excelReporte.js'

export const obtenerReporteAtencion = async (req, res) => {
    try {
        const { mes, usuarioId, vacanteId, pagina = '1', formato = 'json' } = req.query
        const { usuario } = req
        const periodo = obtenerPeriodoIndicadores({ mes })
        const numeroPagina = Number(pagina)
        if (
            typeof pagina !== 'string' ||
            !/^\d+$/.test(pagina) ||
            !Number.isInteger(numeroPagina) ||
            numeroPagina < 1 ||
            numeroPagina > 10000 ||
            !['json', 'xlsx'].includes(formato)
        ) {
            return res.status(400).json({ msg: 'Revisa la pagina y el formato del reporte' })
        }
        for (const id of [usuarioId, vacanteId]) {
            if (id !== undefined && id !== '') {
                validarId(id)
            }
        }
        if (usuario.rol !== 'admin' && usuarioId && usuarioId !== usuario.id) {
            return res.status(403).json({ msg: 'Solo puedes consultar tus casos de atencion' })
        }
        const actorId = usuario.rol === 'admin' ? usuarioId || null : usuario.id
        const configuracion = leerConfiguracion()
        const resultado = await db.transaction(async (transaccion) => {
            const opciones = { transaction: transaccion }
            const usuarios = await Usuario.findAll({
                attributes: ['id', 'nombre'],
                where: {
                    rol: { [Op.in]: ['admin', 'reclutador'] },
                    ...(usuario.rol === 'admin' ? {} : { id: usuario.id }),
                },
                order: [
                    ['nombre', 'ASC'],
                    ['id', 'ASC'],
                ],
                ...opciones,
            })
            const vacantes = await Vacante.findAll({
                attributes: ['id', 'nombre'],
                order: [['nombre', 'ASC']],
                ...opciones,
            })
            if (
                (actorId && !usuarios.some((fila) => String(fila.id) === actorId)) ||
                (vacanteId && !vacantes.some((fila) => String(fila.id) === vacanteId))
            ) {
                throw errorHttp(404, 'Integrante o vacante no encontrado')
            }
            const condicionConversacion = {
                numero_empresa_id: configuracion.idNumeroTelefono || '',
                eliminado_en: null,
                ...condicionVisibilidadConversaciones(usuario, 'conversacion'),
            }
            if (vacanteId) {
                // La vacante visible usa la sesion actual y, si falta, la ultima postulacion.
                condicionConversacion[Op.and] = where(
                    literal(`COALESCE(
                    (SELECT s.vacante_id FROM sesiones_reclutamiento s WHERE s.conversacion_id = conversacion.id),
                    (SELECT p.vacante_id FROM postulaciones p WHERE p.conversacion_id = conversacion.id ORDER BY p.id DESC LIMIT 1)
                )`),
                    vacanteId,
                )
            }
            const agrupados = await EventoAtencion.findAndCountAll({
                attributes: [
                    'conversacion_id',
                    'usuario_id',
                    [fn('MAX', col('eventos_atencion.creado_en')), 'actividad'],
                    [
                        literal(
                            "MAX(CASE WHEN accion = 'resolver' THEN eventos_atencion.creado_en END)",
                        ),
                        'cierre',
                    ],
                    [
                        literal(
                            'MIN(CASE WHEN primera_respuesta_segundos IS NOT NULL THEN eventos_atencion.id END)',
                        ),
                        'primera_id',
                    ],
                ],
                include: [
                    {
                        model: Conversacion,
                        as: 'conversacion',
                        attributes: [],
                        where: condicionConversacion,
                    },
                ],
                where: {
                    creado_en: { [Op.gte]: periodo.inicio, [Op.lt]: periodo.fin },
                    accion: { [Op.in]: ['respuesta', 'resolver'] },
                    usuario_id: actorId || { [Op.in]: usuarios.map((fila) => fila.id) },
                },
                group: ['eventos_atencion.conversacion_id', 'eventos_atencion.usuario_id'],
                order: [
                    [literal('MAX(eventos_atencion.creado_en)'), 'DESC'],
                    ['conversacion_id', 'DESC'],
                    ['usuario_id', 'ASC'],
                ],
                ...(formato === 'xlsx' ? {} : { limit: 25, offset: (numeroPagina - 1) * 25 }),
                raw: true,
                subQuery: false,
                ...opciones,
            })
            const total = agrupados.count.length
            if (formato === 'xlsx' && total > 1048575) {
                throw errorHttp(
                    400,
                    'El reporte excede las filas de Excel; selecciona un integrante o una vacante',
                )
            }
            const ids = [...new Set(agrupados.rows.map((fila) => fila.conversacion_id))]
            const conversaciones = ids.length
                ? await Conversacion.findAll({
                      where: { id: { [Op.in]: ids } },
                      include: [
                          { model: Contacto, as: 'contacto', attributes: ['nombre'] },
                          {
                              model: SesionReclutamiento,
                              as: 'sesion',
                              include: [{ model: Vacante, as: 'vacante' }],
                          },
                          {
                              model: Postulacion,
                              as: 'postulaciones',
                              separate: true,
                              limit: 1,
                              order: [['id', 'DESC']],
                              include: [{ model: Vacante, as: 'vacante' }],
                          },
                      ],
                      ...opciones,
                  })
                : []
            const primerasIds = agrupados.rows.map((fila) => fila.primera_id).filter(Boolean)
            const primeras = primerasIds.length
                ? await EventoAtencion.findAll({
                      attributes: ['id', 'primera_respuesta_segundos'],
                      where: { id: { [Op.in]: primerasIds } },
                      ...opciones,
                  })
                : []
            const porId = new Map(conversaciones.map((fila) => [String(fila.id), fila]))
            const porActor = new Map(usuarios.map((fila) => [String(fila.id), fila.nombre]))
            const porPrimera = new Map(
                primeras.map((fila) => [String(fila.id), Number(fila.primera_respuesta_segundos)]),
            )
            return {
                mes: periodo.mes,
                total,
                pagina: numeroPagina,
                porPagina: 25,
                usuarios: usuarios.map((fila) => ({ id: String(fila.id), nombre: fila.nombre })),
                vacantes: vacantes.map((fila) => ({ id: String(fila.id), nombre: fila.nombre })),
                filas: agrupados.rows.map((fila) => {
                    const chat = porId.get(String(fila.conversacion_id))
                    const postulacion = chat.postulaciones[0]
                    return {
                        id: `${fila.conversacion_id}-${fila.usuario_id}`,
                        candidato:
                            chat.sesion?.datos?.nombre ||
                            postulacion?.nombre ||
                            chat.contacto?.nombre ||
                            'Sin nombre',
                        vacante:
                            chat.sesion?.vacante?.nombre ||
                            postulacion?.vacante?.nombre ||
                            'Sin seleccionar',
                        reclutador: porActor.get(String(fila.usuario_id)),
                        primeraRespuestaSegundos: porPrimera.get(String(fila.primera_id)) ?? null,
                        cierre: fila.cierre
                            ? fila.cierre instanceof Date
                                ? fila.cierre
                                : new Date(`${fila.cierre.replace(' ', 'T')}Z`)
                            : null,
                    }
                }),
            }
        })
        res.set('Cache-Control', 'no-store')
        if (formato === 'xlsx') {
            const archivo = await generarExcelReporte(resultado.filas)
            res.attachment(`reporte-atencion-${resultado.mes}.xlsx`)
            return res.send(Buffer.from(archivo))
        }
        return res.json(resultado)
    } catch (error) {
        if (error.publico && [400, 403, 404].includes(error.status)) {
            return res.status(error.status).json({ msg: error.message })
        }
        console.error('No se pudo generar el reporte de atencion')
        return res.status(500).json({ msg: 'No se pudo generar el reporte de atencion' })
    }
}
