import { Op, col, fn, literal, where } from 'sequelize'
import db from '../config/db.js'
import modelosPredeterminados from '../models/Index.js'
import HistorialService from './HistorialService.js'
import { errorHttp, validarId } from '../helpers/erroresHttp.js'
import { esTelefonoDemo } from '../helpers/demostracion.js'
import {
    condicionResueltasPropias,
    condicionVisibilidadConversaciones,
} from '../helpers/accesoConversaciones.js'
import { NODOS_MAESTRO } from '../config/flujoMaestro.js'

const perfiles = ['id', 'nombre']
const pasos = {
    ...Object.fromEntries(
        Object.entries(NODOS_MAESTRO).map(([codigo, nodo]) => [codigo, nodo.titulo]),
    ),
    menu: 'Menú principal',
    consulta_empleado: 'Consulta de empleado',
    vacante: 'Seleccionando vacante',
    consentimiento: 'Autorización',
    nombre: 'Nombre',
    ciudad: 'Ciudad',
    experiencia: 'Experiencia',
    disponibilidad: 'Disponibilidad',
    confirmacion: 'Revisando datos',
    completado: 'Postulación registrada',
    humano: 'Atención humana',
    cancelado: 'Cancelada',
}

class PanelService {
    constructor({ conexion = db, modelos = modelosPredeterminados, cliente, configuracion }) {
        this.conexion = conexion
        this.modelos = modelos
        this.cliente = cliente
        this.configuracion = configuracion
        this.historial = new HistorialService({ conexion, modelos })
    }

    incluirFicha() {
        const { Contacto, Usuario, SesionReclutamiento, Vacante, Postulacion } = this.modelos
        return [
            { model: Contacto, as: 'contacto' },
            { model: Usuario, as: 'responsable', attributes: perfiles },
            {
                model: Postulacion,
                as: 'postulaciones',
                separate: true,
                limit: 1,
                order: [['id', 'DESC']],
                include: [{ model: Vacante, as: 'vacante' }],
            },
            {
                model: SesionReclutamiento,
                as: 'sesion',
                include: [{ model: Vacante, as: 'vacante' }],
            },
        ]
    }

    estadoBandeja(conversacion, usuario) {
        if (conversacion.estado === 'cerrada') {
            return 'resuelta'
        }

        if (conversacion.usuario_id) {
            return String(conversacion.usuario_id) === usuario.id ? 'mia' : 'asignada'
        }

        return conversacion.estado === 'bot' ? 'bot' : 'sin_asignar'
    }

    presentarMensaje(mensaje) {
        return {
            id: String(mensaje.id),
            tipo: mensaje.direccion,
            texto: mensaje.contenido,
            fecha: mensaje.fecha_meta || mensaje.creado_en,
            procesamiento: mensaje.procesamiento,
            entrega: mensaje.estado_entrega,
            codigoError: mensaje.codigo_error,
            autor: mensaje.usuario_id
                ? mensaje.autor?.nombre || 'Reclutador'
                : 'Bot de reclutamiento',
            solicitudId: mensaje.solicitud_id,
        }
    }

    presentar(conversacion, usuario) {
        const postulacion = conversacion.postulaciones?.[0]
        const datos = {
            ...(postulacion?.get({ plain: true }) || {}),
            ...(conversacion.sesion?.datos || {}),
        }
        return {
            id: String(conversacion.id),
            nombre: datos.nombre || conversacion.contacto.nombre || conversacion.contacto.telefono,
            nombreWhatsApp: conversacion.contacto.nombre || null,
            telefono: conversacion.contacto.telefono,
            ciudad: datos.ciudad || 'Sin registrar',
            vacante:
                (datos.flujoMaestro?.version === '3.0' ? datos.vacanteNombre : null) ||
                conversacion.sesion?.vacante?.nombre ||
                datos.vacanteNombre ||
                postulacion?.vacante?.nombre ||
                'Sin seleccionar',
            experiencia: datos.experiencia || 'Sin registrar',
            disponibilidad: datos.disponibilidad || 'Sin registrar',
            paso: pasos[conversacion.sesion?.paso] || 'Sin iniciar',
            modo: conversacion.estado,
            estado: this.estadoBandeja(conversacion, usuario),
            responsable: conversacion.responsable?.nombre || null,
            puedeGestionar:
                !conversacion.usuario_id ||
                String(conversacion.usuario_id) === usuario.id ||
                usuario.rol === 'admin',
            nota: conversacion.nota || '',
            postulacion: postulacion
                ? {
                      id: String(postulacion.id),
                      estado: postulacion.estado,
                      fecha: postulacion.creado_en,
                  }
                : null,
            actualizadaEn: conversacion.ultimo_mensaje_en,
            sinLeer: conversacion.sinLeer || 0,
            ultimoEntranteId: conversacion.ultimoEntranteId || '0',
            mensajes: (conversacion.mensajes || []).map((mensaje) =>
                this.presentarMensaje(mensaje),
            ),
        }
    }

    async listar(usuario, consulta) {
        const { Conversacion, Mensaje, Usuario } = this.modelos
        const pagina = Number(consulta.pagina || 1)
        const busqueda = String(consulta.busqueda || '')
            .trim()
            .slice(0, 100)
        const esAdmin = usuario.rol === 'admin'
        const filtro = String(consulta.estado || (esAdmin ? 'todas' : 'sin_asignar'))

        if (
            !Number.isInteger(pagina) ||
            pagina < 1 ||
            pagina > 10000 ||
            !['todas', 'mia', 'sin_asignar', 'bot', 'resuelta'].includes(filtro)
        ) {
            throw errorHttp(400, 'Filtro de conversaciones invalido')
        }

        if (filtro === 'todas' && !esAdmin) {
            throw errorHttp(403, 'Solo un administrador puede ver todas las conversaciones')
        }

        const base = {
            numero_empresa_id: this.configuracion.idNumeroTelefono || '',
            eliminado_en: null,
            ...condicionVisibilidadConversaciones(usuario),
        }
        const filtros = {
            todas: {},
            mia: { usuario_id: usuario.id, estado: 'humano' },
            sin_asignar: { estado: 'humano', usuario_id: null },
            bot: { estado: 'bot' },
            resuelta: esAdmin ? { estado: 'cerrada' } : condicionResueltasPropias(usuario),
        }
        if (!esAdmin) {
            delete filtros.todas
        }
        const condicion = { ...base, ...filtros[filtro] }

        if (busqueda) {
            const patron = `%${busqueda}%`
            condicion[Op.and] = [
                filtros[filtro],
                {
                    [Op.or]: [
                        { '$contacto.nombre$': { [Op.like]: patron } },
                        { '$contacto.telefono$': { [Op.like]: patron } },
                        { '$sesion.vacante.nombre$': { [Op.like]: patron } },
                        where(
                            fn(
                                'JSON_UNQUOTE',
                                fn('JSON_EXTRACT', col('sesion.datos'), literal("'$.nombre'")),
                            ),
                            {
                                [Op.like]: patron,
                            },
                        ),
                    ],
                },
            ]
        }

        const resultado = await Conversacion.findAndCountAll({
            where: condicion,
            include: [
                ...this.incluirFicha(),
                {
                    model: Mensaje,
                    as: 'mensajes',
                    separate: true,
                    limit: 1,
                    order: [['id', 'DESC']],
                    include: [{ model: Usuario, as: 'autor', attributes: perfiles }],
                },
            ],
            order: [
                ['ultimo_mensaje_en', 'DESC'],
                ['id', 'DESC'],
            ],
            limit: 40,
            offset: (pagina - 1) * 40,
            distinct: true,
        })
        const conteos = {}

        for (const [clave, condicionFiltro] of Object.entries(filtros)) {
            conteos[clave] = await Conversacion.count({ where: { ...base, ...condicionFiltro } })
        }

        await this.agregarLecturas(resultado.rows, usuario)

        return {
            conversaciones: resultado.rows.map((conversacion) =>
                this.presentar(conversacion, usuario),
            ),
            conteos,
            hayMas: pagina * 40 < resultado.count,
        }
    }

    async buscar(id, transaccion = null, usuario = null) {
        validarId(id)
        const conversacion = await this.modelos.Conversacion.findOne({
            where: {
                id,
                numero_empresa_id: this.configuracion.idNumeroTelefono || '',
                eliminado_en: null,
                ...(usuario ? condicionVisibilidadConversaciones(usuario) : {}),
            },
            transaction: transaccion,
            ...(transaccion ? { lock: transaccion.LOCK.UPDATE } : {}),
        })

        if (!conversacion) {
            throw errorHttp(404, 'Conversación no encontrada')
        }

        return conversacion
    }

    async agregarLecturas(conversaciones, usuario) {
        if (!conversaciones.length) {
            return
        }
        const { LecturaConversacion, Mensaje } = this.modelos
        const lecturas = await LecturaConversacion.findAll({
            where: {
                usuario_id: usuario.id,
                conversacion_id: { [Op.in]: conversaciones.map((conversacion) => conversacion.id) },
            },
        })
        const limites = new Map(
            lecturas.map((lectura) => [String(lectura.conversacion_id), lectura.ultimo_mensaje_id]),
        )
        const pendientes = await Mensaje.findAll({
            attributes: [
                'conversacion_id',
                [fn('COUNT', col('id')), 'cantidad'],
                [fn('MAX', col('id')), 'ultimo_id'],
            ],
            where: {
                direccion: 'entrante',
                [Op.or]: conversaciones.map((conversacion) => ({
                    conversacion_id: conversacion.id,
                    id: { [Op.gt]: limites.get(String(conversacion.id)) || '0' },
                })),
            },
            group: ['conversacion_id'],
            raw: true,
        })
        const porConversacion = new Map(
            pendientes.map((pendiente) => [String(pendiente.conversacion_id), pendiente]),
        )
        for (const conversacion of conversaciones) {
            const pendiente = porConversacion.get(String(conversacion.id))
            conversacion.sinLeer = Number(pendiente?.cantidad || 0)
            conversacion.ultimoEntranteId = String(pendiente?.ultimo_id || '0')
        }
    }

    async obtener(id, usuario, antes = null) {
        await this.buscar(id, null, usuario)
        const { Conversacion, Mensaje, Usuario } = this.modelos
        if (antes) {
            validarId(antes)
        }
        const conversacion = await Conversacion.findOne({
            where: { id, ...condicionVisibilidadConversaciones(usuario) },
            include: this.incluirFicha(),
        })
        if (!conversacion) {
            throw errorHttp(404, 'Conversación no encontrada')
        }
        const mensajes = await Mensaje.findAll({
            where: { conversacion_id: id, ...(antes ? { id: { [Op.lt]: antes } } : {}) },
            include: [{ model: Usuario, as: 'autor', attributes: perfiles }],
            order: [['id', 'DESC']],
            limit: 101,
        })
        const hayAnteriores = mensajes.length > 100
        conversacion.mensajes = mensajes.slice(0, 100).reverse()
        const entrada = await Mensaje.findOne({
            where: { conversacion_id: id, direccion: 'entrante' },
            order: [['id', 'DESC']],
        })
        const fechaEntrada = entrada?.fecha_meta || entrada?.creado_en
        const ventanaAbierta = Boolean(
            fechaEntrada && Date.now() - fechaEntrada.getTime() < 24 * 60 * 60 * 1000,
        )
        return {
            ...this.presentar(conversacion, usuario),
            hayAnteriores,
            ventanaAbierta,
            simulacion:
                this.configuracion.modo === 'mock' ||
                esTelefonoDemo(conversacion.contacto.telefono),
        }
    }

    comprobarResponsable(conversacion, usuario) {
        if (
            conversacion.usuario_id &&
            String(conversacion.usuario_id) !== usuario.id &&
            usuario.rol !== 'admin'
        ) {
            throw errorHttp(409, 'Otro reclutador está atendiendo esta conversación')
        }
    }

    async comprobarEnvios(conversacion, transaccion) {
        const envio = await this.modelos.Mensaje.findOne({
            where: { conversacion_id: conversacion.id, procesamiento: 'enviando' },
            transaction: transaccion,
        })

        if (envio) {
            throw errorHttp(
                409,
                'Hay un envío en curso. Espera a que termine antes de cambiar la atención',
            )
        }
    }

    async cambiarEstado(id, usuario, accion) {
        if (!['tomar', 'resolver', 'bot', 'liberar'].includes(accion)) {
            throw errorHttp(400, 'Acción invalida')
        }

        await this.conexion.transaction(async (transaccion) => {
            const conversacion = await this.buscar(id, transaccion, usuario)
            this.comprobarResponsable(conversacion, usuario)
            await this.comprobarEnvios(conversacion, transaccion)
            const estado = accion === 'resolver' ? 'cerrada' : accion === 'bot' ? 'bot' : 'humano'
            const usuarioId = accion === 'tomar' ? usuario.id : null
            if (
                conversacion.estado === estado &&
                String(conversacion.usuario_id || '') === String(usuarioId || '')
            ) {
                return
            }
            await this.modelos.EventoAtencion.create(
                { conversacion_id: id, usuario_id: usuario.id, accion },
                { transaction: transaccion },
            )
            await this.modelos.Mensaje.update(
                { procesamiento: 'cancelado' },
                {
                    where: {
                        conversacion_id: id,
                        direccion: 'saliente',
                        usuario_id: null,
                        procesamiento: { [Op.in]: ['pendiente', 'fallido'] },
                    },
                    transaction: transaccion,
                },
            )
            await conversacion.update(
                { estado, usuario_id: usuarioId },
                { transaction: transaccion },
            )

            // Una derivacion humana vuelve al menu en el siguiente mensaje del candidato.
            // Los borradores interrumpidos en otro paso conservan su avance.
            if (accion === 'bot') {
                await this.modelos.SesionReclutamiento.update(
                    { paso: 'menu' },
                    { where: { conversacion_id: id, paso: 'humano' }, transaction: transaccion },
                )
            }
        })
        return this.obtener(id, usuario)
    }

    async enviar(id, usuario, { texto, solicitudId } = {}) {
        if (
            typeof texto !== 'string' ||
            !texto.trim() ||
            texto.length > 4096 ||
            typeof solicitudId !== 'string' ||
            !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
                solicitudId,
            )
        ) {
            throw errorHttp(400, 'Revisa el mensaje y su identificador de envío')
        }

        let telefono
        let repetido = false
        const salida = await this.conexion.transaction(async (transaccion) => {
            const conversacion = await this.buscar(id, transaccion, usuario)
            this.comprobarResponsable(conversacion, usuario)
            const existente = await this.modelos.Mensaje.findOne({
                where: { solicitud_id: solicitudId },
                transaction: transaccion,
            })

            if (existente) {
                if (
                    String(existente.conversacion_id) !== id ||
                    String(existente.usuario_id) !== usuario.id ||
                    existente.contenido !== texto.trim()
                ) {
                    throw errorHttp(409, 'El identificador de envío ya está en uso')
                }
                repetido = true
                return existente
            }

            if (
                conversacion.estado !== 'humano' ||
                String(conversacion.usuario_id) !== usuario.id
            ) {
                throw errorHttp(409, 'Toma la conversación antes de enviar mensajes')
            }

            await this.comprobarEnvios(conversacion, transaccion)
            const entrada = await this.modelos.Mensaje.findOne({
                where: { conversacion_id: id, direccion: 'entrante' },
                order: [['id', 'DESC']],
                transaction: transaccion,
            })
            const fecha = entrada?.fecha_meta || entrada?.creado_en

            if (!fecha || Date.now() - fecha.getTime() >= 24 * 60 * 60 * 1000) {
                throw errorHttp(
                    409,
                    'La ventana de 24 horas terminó. Espera un nuevo mensaje del candidato para responder',
                )
            }

            const contacto = await this.modelos.Contacto.findByPk(conversacion.contacto_id, {
                transaction: transaccion,
            })
            telefono = contacto.telefono
            return this.modelos.Mensaje.create(
                {
                    conversacion_id: id,
                    usuario_id: usuario.id,
                    solicitud_id: solicitudId,
                    contenido: texto.trim(),
                    direccion: 'saliente',
                    procesamiento: 'enviando',
                    intentos: 1,
                },
                { transaction: transaccion },
            )
        })

        if (!repetido) {
            let resultado
            try {
                resultado = await this.cliente.enviarTexto(telefono, texto.trim())
            } catch (error) {
                await this.historial.registrarFallo(salida.id, error)
                return {
                    conversacion: await this.obtener(id, usuario),
                    mensajeId: String(salida.id),
                }
            }

            await this.historial.confirmarEnvio(salida.id, resultado)
        }

        return { conversacion: await this.obtener(id, usuario), mensajeId: String(salida.id) }
    }
}

export default PanelService
