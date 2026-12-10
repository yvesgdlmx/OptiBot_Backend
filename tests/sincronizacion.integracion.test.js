import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { leerConfiguracion } from '../config/entorno.js'
import { crearGrupoConexiones } from '../config/mysql.js'
import { crearConexion } from '../config/db.js'
import { crearModelos } from '../models/Index.js'
import { prepararCatalogo, comprobarTablas } from '../config/inicializacion.js'
import { crearDatosDemo } from '../helpers/datosDemo.js'
import PanelService from '../services/PanelService.js'
import WhatsAppService from '../services/WhatsAppService.js'

test(
    'creacion automatica sin migraciones conserva los datos y las tablas existentes',
    {
        skip: process.env.npm_lifecycle_event !== 'test:integracion',
    },
    async (contexto) => {
        const nombre = `wa_pruebas_${randomBytes(8).toString('hex')}`
        const configuracion = {
            ...leerConfiguracion({ ...process.env, BD_MODO: 'mysql' }).baseDatos,
            nombre,
        }
        const administracion = crearGrupoConexiones({ ...configuracion, nombre: undefined })
        let conexion
        let creada = false
        contexto.after(async () => {
            await conexion?.close()
            try {
                if (creada && /^wa_pruebas_[a-f0-9]{16}$/.test(nombre)) {
                    await administracion.query(`DROP DATABASE \`${nombre}\``)
                }
            } finally {
                await administracion.end()
            }
        })
        await administracion.query(
            `CREATE DATABASE \`${nombre}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
        )
        creada = true
        conexion = crearConexion(configuracion)
        const modelos = crearModelos(conexion)
        await conexion.authenticate()
        await conexion.sync()
        await prepararCatalogo(modelos)
        await comprobarTablas(modelos)
        assert.equal(await modelos.Vacante.count(), 3)
        const vacante = await modelos.Vacante.findOne({ where: { clave: 'produccion' } })
        await vacante.update({ nombre: 'Nombre conservado', activa: false })
        const contacto = await modelos.Contacto.create({
            telefono: '525555555599',
            nombre: 'Prueba',
        })
        const conversacion = await modelos.Conversacion.create({
            contacto_id: contacto.id,
            numero_empresa_id: '12345',
            ultimo_mensaje_en: new Date(),
        })
        const mensaje = await modelos.Mensaje.create({
            conversacion_id: conversacion.id,
            direccion: 'entrante',
            contenido: 'Mensaje conservado',
            procesamiento: 'recibido',
        })
        // Simular una base existente a la que todavia le falta la tabla nueva.
        await modelos.EventoAtencion.drop()
        await conexion.sync()
        await prepararCatalogo(modelos)
        await comprobarTablas(modelos)
        assert.equal((await modelos.Mensaje.findByPk(mensaje.id)).contenido, 'Mensaje conservado')
        assert.equal((await modelos.Vacante.findByPk(vacante.id)).nombre, 'Nombre conservado')
        assert.equal((await modelos.Vacante.findByPk(vacante.id)).activa, false)
        assert.equal(await modelos.Vacante.count(), 3)
        await modelos.EventoAtencion.create({
            conversacion_id: conversacion.id,
            mensaje_id: mensaje.id,
            accion: 'solicitud',
        })
        await mensaje.destroy()
        assert.equal(await modelos.EventoAtencion.count(), 0)
        await modelos.EventoAtencion.create({
            conversacion_id: conversacion.id,
            accion: 'solicitud',
        })
        await conversacion.destroy()
        assert.equal(await modelos.EventoAtencion.count(), 0)
        // sync no crea ni requiere la tabla de control de migraciones.
        const tablas = await conexion.getQueryInterface().showAllTables()
        assert.equal(tablas.includes('migraciones'), false)
        const configuracionDemo = {
            baseDatos: { ...configuracion, modo: 'mysql' },
            idNumeroTelefono: '12345',
            modo: 'live',
        }
        const passwords = Array.from(
            { length: 5 },
            (_, indice) => `Clave demo temporal ${indice + 1}!`,
        )
        const datosDemo = {
            conexion,
            modelos,
            configuracion: configuracionDemo,
            passwords,
            cantidad: 40,
        }
        const resumen = await crearDatosDemo(datosDemo)
        assert.deepEqual(resumen, { usuariosCreados: 5, conversacionesCreadas: 40 })
        assert.equal(await modelos.Conversacion.count(), 40)
        assert.equal(await modelos.EventoAtencion.count({ where: { accion: 'respuesta' } }), 26)
        assert.equal(await modelos.EventoAtencion.count({ where: { accion: 'resolver' } }), 15)
        assert.equal(
            await modelos.Conversacion.count({
                where: {
                    estado: 'humano',
                    usuario_id: { [(await import('sequelize')).Op.ne]: null },
                },
            }),
            15,
        )
        const cuenta = await modelos.Usuario.findOne({
            where: { email: 'reclutador.demo4@optimex.local' },
        })
        assert.ok(await cuenta.verificarPassword(passwords[3]))
        const hashOriginal = cuenta.password_hash
        await cuenta.update({ nombre: '[Demo] Diego Ramos' })
        const candidato = await modelos.Contacto.findOne({ where: { telefono: 'DEMO-000001' } })
        await candidato.update({ nombre: '[Demo] Candidato 01' })
        const chatAnterior = await modelos.Conversacion.findOne({
            where: { contacto_id: candidato.id },
        })
        await chatAnterior.update({
            nota: 'DEMOSTRACION: datos ficticios para probar el panel y los indicadores. No se envio nada a WhatsApp.',
        })
        const sesionAnterior = await modelos.SesionReclutamiento.findByPk(chatAnterior.id)
        await sesionAnterior.update({
            datos: {
                ...sesionAnterior.datos,
                nombre: '[Demo] Candidato 01',
                ciudad: 'Guadalajara (demostracion)',
                experiencia: 'Experiencia ficticia para probar la ficha del candidato.',
                disponibilidad: 'Turno de ejemplo',
            },
        })
        const mensajeAnterior = await modelos.Mensaje.findOne({
            where: { id_meta: 'demo.v1.12345.0.1' },
        })
        const contenidoOriginal = mensajeAnterior.contenido
        await mensajeAnterior.update({ contenido: `[DEMO] ${contenidoOriginal}` })
        const cuantosMensajes = await modelos.Mensaje.count()
        assert.deepEqual(await crearDatosDemo(datosDemo), {
            usuariosCreados: 0,
            conversacionesCreadas: 0,
        })
        assert.equal(await modelos.Mensaje.count(), cuantosMensajes)
        assert.equal((await cuenta.reload()).nombre, 'Diego Ramos')
        assert.equal(cuenta.password_hash, hashOriginal)
        assert.equal((await candidato.reload()).nombre, 'María Fernanda García')
        assert.equal((await sesionAnterior.reload()).datos.nombre, 'María Fernanda García')
        assert.equal(sesionAnterior.datos.ciudad, 'Guadalajara')
        assert.equal((await chatAnterior.reload()).nota, '')
        assert.equal((await mensajeAnterior.reload()).contenido, contenidoOriginal)
        assert.equal(await modelos.EventoAtencion.count({ where: { accion: 'respuesta' } }), 26)
        assert.equal((await modelos.Contacto.findByPk(contacto.id)).nombre, 'Prueba')
        const demoPendiente = await modelos.Conversacion.findOne({
            include: [
                { model: modelos.Contacto, as: 'contacto', where: { telefono: 'DEMO-000030' } },
            ],
        })
        const panel = new PanelService({
            conexion,
            modelos,
            configuracion: configuracionDemo,
            cliente: new WhatsAppService(configuracionDemo, () => {
                throw new Error('No debe llamar a Meta')
            }),
        })
        const antes = await modelos.EventoAtencion.count({ where: { accion: 'respuesta' } })
        const solicitudId = (await import('node:crypto')).randomUUID()
        await panel.enviar(
            String(demoPendiente.id),
            { id: String(cuenta.id), rol: 'reclutador' },
            { texto: 'Probando indicadores locales', solicitudId },
        )
        assert.equal(
            await modelos.EventoAtencion.count({ where: { accion: 'respuesta' } }),
            antes + 1,
        )
        await panel.enviar(
            String(demoPendiente.id),
            { id: String(cuenta.id), rol: 'reclutador' },
            { texto: 'Probando indicadores locales', solicitudId },
        )
        assert.equal(
            await modelos.EventoAtencion.count({ where: { accion: 'respuesta' } }),
            antes + 1,
        )
        const snapshot = await modelos.Mensaje.count()
        await assert.rejects(() =>
            crearDatosDemo({
                ...datosDemo,
                passwords: passwords.map(() => 'Otra clave incorrecta 2026!'),
            }),
        )
        assert.equal(await modelos.Mensaje.count(), snapshot)
        await chatAnterior.update({ nota: 'Seguimiento del equipo' })
        const resumenAmpliacion = await crearDatosDemo({ ...datosDemo, cantidad: 200 })
        assert.deepEqual(resumenAmpliacion, { usuariosCreados: 0, conversacionesCreadas: 160 })
        assert.equal(await modelos.Conversacion.count(), 200)
        assert.equal(await modelos.Usuario.count(), 5)
        assert.equal((await chatAnterior.reload()).nota, 'Seguimiento del equipo')
        assert.equal((await cuenta.reload()).password_hash, hashOriginal)
        assert.equal((await mensajeAnterior.reload()).contenido, contenidoOriginal)
        assert.equal(await modelos.EventoAtencion.count({ where: { accion: 'resolver' } }), 75)
        assert.equal(await modelos.EventoAtencion.count({ where: { accion: 'respuesta' } }), 131)
        assert.deepEqual(await crearDatosDemo({ ...datosDemo, cantidad: 200 }), {
            usuariosCreados: 0,
            conversacionesCreadas: 0,
        })
        assert.equal(await modelos.Conversacion.count(), 200)
    },
)
