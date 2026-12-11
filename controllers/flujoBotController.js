import db from '../config/db.js'
import ConfiguracionFlujo from '../models/ConfiguracionFlujo.js'
import Vacante from '../models/Vacante.js'
import ReclutamientoService from '../services/ReclutamientoService.js'
import {
    crearFlujoInicial,
    validarEstructuraFlujo,
    revisarConexionesFlujo,
    compilarFlujo,
    quitarNodosRetirados,
} from '../helpers/configuracionFlujo.js'
import { REFERENCIA_DOCUMENTO } from '../config/referenciaFlujo.js'
import { errorHttp } from '../helpers/erroresHttp.js'

const presentar = (registro) => ({
    revision: registro?.revision || 0,
    version: registro?.version || 0,
    publicadoEn: registro?.publicado_en || null,
    pendientePublicar:
        !registro?.publicado ||
        JSON.stringify(quitarNodosRetirados(registro.borrador)) !==
            JSON.stringify(quitarNodosRetirados(registro.publicado)),
    configuracion: quitarNodosRetirados(registro?.borrador) || crearFlujoInicial(),
    base: crearFlujoInicial(),
    documento: REFERENCIA_DOCUMENTO,
})

const responderError = (res, error) => {
    if (error.publico && [400, 409].includes(error.status)) {
        return res.status(error.status).json({ msg: error.message })
    }
    console.error('No se pudo gestionar la configuracion del flujo')
    return res.status(500).json({
        msg: 'No se pudo gestionar el flujo. Revisa que el backend haya creado sus tablas al iniciar',
    })
}

export const obtenerFlujoBot = async (req, res) => {
    try {
        const registro = await ConfiguracionFlujo.findByPk(1)
        const resultado = presentar(registro)
        if (!registro) {
            const vacantes = await Vacante.findAll({ attributes: ['clave', 'activa'] })
            resultado.configuracion.areas = resultado.configuracion.areas.map((area) => ({
                ...area,
                activo: vacantes.find((fila) => fila.clave === area.clave)?.activa ?? false,
            }))
            resultado.configuracion.nodos = resultado.configuracion.nodos.map((nodo) => {
                const area = resultado.configuracion.areas.find((fila) => fila.nodo === nodo.codigo)
                return area ? { ...nodo, habilitado: area.activo } : nodo
            })
        }
        res.set('Cache-Control', 'no-store')
        return res.json(resultado)
    } catch (error) {
        return responderError(res, error)
    }
}

export const guardarFlujoBot = async (req, res) => {
    try {
        const { revision, configuracion: entrada } = req.body || {}
        const configuracion = quitarNodosRetirados(entrada)
        if (!Number.isInteger(revision) || revision < 0) {
            return res.status(400).json({ msg: 'La revisión del borrador no es válida' })
        }
        const errores = validarEstructuraFlujo(configuracion)
        if (errores.length) {
            return res.status(400).json({ msg: errores[0], errores })
        }
        const registro = await db.transaction(async (transaccion) => {
            const [actual] = await ConfiguracionFlujo.findOrCreate({
                where: { id: 1 },
                defaults: { borrador: crearFlujoInicial() },
                transaction: transaccion,
            })
            await actual.reload({ transaction: transaccion, lock: transaccion.LOCK.UPDATE })
            if (actual.revision !== revision) {
                throw errorHttp(
                    409,
                    'Otro administrador modificó el flujo. Recarga antes de guardar para no sobrescribir sus cambios',
                )
            }
            await actual.update(
                {
                    borrador: configuracion,
                    revision: revision + 1,
                    actualizado_por: req.usuario.id,
                },
                { transaction: transaccion },
            )
            return actual
        })
        return res.json({ ...presentar(registro), ...revisarConexionesFlujo(configuracion) })
    } catch (error) {
        return responderError(res, error)
    }
}

export const publicarFlujoBot = async (req, res) => {
    try {
        const { revision } = req.body || {}
        if (!Number.isInteger(revision) || revision < 1) {
            return res.status(400).json({ msg: 'Guarda el borrador antes de publicarlo' })
        }
        const registro = await db.transaction(async (transaccion) => {
            const actual = await ConfiguracionFlujo.findByPk(1, {
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })
            if (!actual || actual.revision !== revision) {
                throw errorHttp(
                    409,
                    'El borrador cambió. Recarga y revisa la versión antes de publicarla',
                )
            }
            const configuracion = quitarNodosRetirados(actual.borrador)
            const errores = [...validarEstructuraFlujo(configuracion)]
            if (!errores.length) {
                errores.push(...revisarConexionesFlujo(configuracion).errores)
            }
            if (errores.length) {
                throw errorHttp(400, errores[0])
            }
            if (
                actual.publicado &&
                JSON.stringify(quitarNodosRetirados(actual.publicado)) ===
                    JSON.stringify(configuracion)
            ) {
                throw errorHttp(400, 'Este borrador ya está publicado')
            }
            for (const area of compilarFlujo(configuracion).areas) {
                await Vacante.update(
                    { activa: area.activo },
                    { where: { clave: area.clave }, transaction: transaccion },
                )
            }
            await actual.update(
                {
                    borrador: configuracion,
                    publicado: configuracion,
                    version: actual.version + 1,
                    revision: actual.revision + 1,
                    publicado_por: req.usuario.id,
                    publicado_en: new Date(),
                },
                { transaction: transaccion },
            )
            return actual
        })
        return res.json(presentar(registro))
    } catch (error) {
        return responderError(res, error)
    }
}

export const simularFlujoBot = async (req, res) => {
    try {
        const { configuracion: borrador, mensaje = 'MENÚ', sesion: entrada } = req.body || {}
        const configuracion = quitarNodosRetirados(borrador)
        const errores = validarEstructuraFlujo(configuracion)
        if (!errores.length) {
            errores.push(...revisarConexionesFlujo(configuracion).errores)
        }
        if (
            errores.length ||
            typeof mensaje !== 'string' ||
            mensaje.length > 150 ||
            (entrada &&
                (typeof entrada !== 'object' ||
                    typeof entrada.paso !== 'string' ||
                    entrada.paso.length > 40))
        ) {
            return res.status(400).json({ msg: errores[0] || 'Revisa el mensaje de prueba' })
        }
        if (entrada?.atencionHumana) {
            return res.json({
                texto: 'El bot está pausado y la conversación espera atención humana. Reinicia la prueba para recorrer el flujo de nuevo.',
                sesion: entrada,
            })
        }
        const catalogo = await Vacante.findAll({ attributes: ['id', 'clave', 'activa'] })
        const compilado = compilarFlujo(configuracion)
        const vacantes = catalogo.map((fila) => ({
            id: fila.id,
            clave: fila.clave,
            activa:
                compilado.areas.find((area) => area.clave === fila.clave)?.activo ?? fila.activa,
        }))
        const sesion = {
            paso: entrada?.paso || 'M00',
            datos: { flujoMaestro: entrada?.datos?.flujoMaestro || {} },
            async update(cambios) {
                Object.assign(this, cambios)
                return this
            },
        }
        const servicio = new ReclutamientoService({
            ...compilado,
            cargarConfiguracion: false,
            modelos: {
                SesionReclutamiento: {
                    async findByPk() {
                        return sesion
                    },
                },
                Vacante: {
                    async findAll() {
                        return vacantes
                    },
                },
            },
        })
        const resultado = await servicio.resolver({
            conversacion: { id: 0 },
            texto: mensaje,
            transaccion: { LOCK: { UPDATE: 'UPDATE' } },
        })
        return res.json({
            texto: resultado.texto,
            sesion: {
                paso: sesion.paso,
                datos: sesion.datos,
                atencionHumana: Boolean(resultado.derivarHumano),
            },
        })
    } catch (error) {
        return responderError(res, error)
    }
}
