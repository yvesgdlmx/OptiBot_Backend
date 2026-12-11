import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID, scryptSync } from 'node:crypto'
import { once } from 'node:events'
import { leerConfiguracion } from '../config/entorno.js'
import { crearGrupoConexiones } from '../config/mysql.js'
import { aplicarMigraciones } from '../scripts/migrar.js'
import { crearHash } from '../helpers/password.js'

test(
    'panel autenticado con MySQL y transporte WhatsApp simulado',
    {
        skip: process.env.npm_lifecycle_event !== 'test:integracion',
    },
    async (contexto) => {
        const nombre = `wa_pruebas_${randomBytes(8).toString('hex')}`
        const configuracion = leerConfiguracion({
            ...process.env,
            BD_MODO: 'mysql',
            BD_NOMBRE: nombre,
        })
        configuracion.idNumeroTelefono = '12345'
        const administracion = crearGrupoConexiones({
            ...configuracion.baseDatos,
            nombre: undefined,
        })
        let conexion
        let servidor
        let creada = false

        contexto.after(async () => {
            if (servidor) {
                servidor.closeAllConnections()
                await new Promise((resolve) => servidor.close(resolve))
            }
            await conexion?.close()
            try {
                if (creada && /^wa_pruebas_[a-f0-9]{16}$/.test(nombre)) {
                    await administracion.query(`DROP DATABASE \`${nombre}\``)
                }
            } finally {
                await administracion.end()
            }
        })

        await aplicarMigraciones(configuracion.baseDatos)
        creada = true
        // Importar los modelos normales con la base temporal ya seleccionada.
        // Asi se prueban los controladores con sus imports reales, sin cambiar su estilo.
        process.env.BD_NOMBRE = nombre
        process.env.WHATSAPP_PHONE_NUMBER_ID = '12345'
        process.env.WHATSAPP_MODE = 'mock'
        const { default: db } = await import('../config/db.js')
        const { default: modelos } = await import('../models/Index.js')
        const { crearAplicacion } = await import('../index.js')
        const { default: HistorialService } = await import('../services/HistorialService.js')
        const { default: WhatsAppService } = await import('../services/WhatsAppService.js')
        conexion = db
        await modelos.ConfiguracionFlujo.sync()
        const historial = new HistorialService({ conexion, modelos })
        const hash = await crearHash('Clave de prueba temporal 2026')
        const usuario = await modelos.Usuario.create({
            nombre: 'Reclutador de prueba',
            email: 'uno@example.test',
            password_hash: hash,
            rol: 'reclutador',
        })
        await modelos.Usuario.create({
            nombre: 'Otra persona',
            email: 'dos@example.test',
            password_hash: hash,
            rol: 'reclutador',
        })
        let envios = 0
        let fallo = null
        let desbloquear
        let avisarEnvio
        const cliente = {
            async enviarTexto() {
                envios++
                avisarEnvio?.()
                if (desbloquear) {
                    await new Promise((resolve) => {
                        desbloquear.resolve = resolve
                    })
                }
                if (fallo) {
                    throw fallo
                }
                return { id: `wamid.panel.${envios}` }
            },
        }
        const app = crearAplicacion(configuracion, {
            cliente,
            conversaciones: {},
            registrador: { error() {} },
        })
        // Sustituir solo el transporte externo, sin inyectar servicios en req.app.
        contexto.mock.method(WhatsAppService.prototype, 'enviarTexto', (...argumentos) =>
            cliente.enviarTexto(...argumentos),
        )
        servidor = app.listen(0, '127.0.0.1')
        await once(servidor, 'listening')
        const base = `http://127.0.0.1:${servidor.address().port}/api`
        const solicitar = async (ruta, token, metodo = 'GET', datos) => {
            const respuesta = await fetch(`${base}${ruta}`, {
                method: metodo,
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                ...(datos === undefined ? {} : { body: JSON.stringify(datos) }),
            })
            return {
                status: respuesta.status,
                data: respuesta.status === 204 ? null : await respuesta.json(),
            }
        }
        const login = (email = 'uno@example.test') =>
            solicitar('/usuarios/login', null, 'POST', {
                email,
                password: 'Clave de prueba temporal 2026',
            })
        let token
        let otroToken
        let id
        const entrada = async (sufijo, fecha = new Date()) =>
            historial.guardarEntrada({
                telefono: '525555555580',
                nombre: 'Contacto de prueba',
                idNumeroEmpresa: '12345',
                idMeta: `wamid.panel.entrada.${sufijo}`,
                texto: 'Hola',
                fecha,
                respuesta: 'Respuesta preparada',
            })

        await contexto.test(
            'login, perfil privado, caducidad y cierre revocable sin exponer hashes',
            async () => {
                assert.equal((await solicitar('/conversaciones')).status, 401)
                assert.equal(
                    (
                        await solicitar('/usuarios/login', null, 'POST', {
                            email: 'uno@example.test',
                            password: 'incorrecta',
                        })
                    ).status,
                    401,
                )
                const acceso = await login()
                token = acceso.data.token
                assert.equal(acceso.status, 200)
                assert.equal(acceso.data.usuario.password_hash, undefined)
                assert.equal(
                    (await solicitar('/usuarios/perfil', token)).data.id,
                    String(usuario.id),
                )
                const sesion = await modelos.SesionUsuario.findOne()
                assert.notEqual(sesion.token_hash, token)
                await sesion.update({ expira_en: new Date(Date.now() - 1000) })
                assert.equal((await solicitar('/usuarios/perfil', token)).status, 401)
                token = (await login()).data.token
                assert.equal(
                    (await solicitar('/usuarios/cerrar-sesion', token, 'POST', {})).status,
                    204,
                )
                assert.equal((await solicitar('/usuarios/perfil', token)).status, 401)
                token = (await login()).data.token
                otroToken = (await login('dos@example.test')).data.token
            },
        )

        await contexto.test(
            'un inicio de sesion correcto migra scrypt a bcrypt sin cambiar la clave',
            async () => {
                const sal = 'a'.repeat(32)
                const clave = scryptSync('Clave de prueba temporal 2026', sal, 64, {
                    N: 32768,
                    r: 8,
                    p: 1,
                    maxmem: 64 * 1024 * 1024,
                })
                const anterior = await modelos.Usuario.create({
                    nombre: 'Usuario anterior',
                    email: 'anterior@example.test',
                    password_hash: `scrypt:${sal}:${clave.toString('hex')}`,
                })
                assert.equal((await login('anterior@example.test')).status, 200)
                await anterior.reload()
                assert.match(anterior.password_hash, /^\$2b\$12\$/)
                assert.equal((await login('anterior@example.test')).status, 200)
            },
        )

        await contexto.test(
            'lista y ficha muestran datos reales, notas persistentes y busqueda del candidato',
            async () => {
                await entrada('primera')
                const conversacion = await modelos.Conversacion.findOne()
                id = String(conversacion.id)
                const vacante = await modelos.Vacante.findOne()
                await modelos.SesionReclutamiento.create({
                    conversacion_id: id,
                    paso: 'humano',
                    vacante_id: vacante.id,
                    datos: { nombre: 'Nombre registrado', ciudad: 'Ciudad de prueba' },
                })
                await conversacion.update({ estado: 'humano' })
                const lista = await solicitar('/conversaciones?busqueda=registrado', token)
                assert.equal(lista.status, 200)
                assert.equal(lista.data.conversaciones.length, 1)
                assert.equal(lista.data.conversaciones[0].nombre, 'Nombre registrado')
                assert.equal(lista.data.conversaciones[0].nombreWhatsApp, 'Contacto de prueba')
                const ficha = await solicitar(`/conversaciones/${id}`, token)
                assert.equal(ficha.status, 200)
                assert.equal(ficha.data.nombreWhatsApp, 'Contacto de prueba')
                assert.equal(ficha.data.telefono, '525555555580')
                await modelos.Contacto.update(
                    { nombre: null },
                    { where: { id: conversacion.contacto_id } },
                )
                const sinPerfil = await solicitar(`/conversaciones/${id}`, token)
                assert.equal(sinPerfil.data.nombreWhatsApp, null)
                assert.equal(sinPerfil.data.nombre, 'Nombre registrado')
                await modelos.Contacto.update(
                    { nombre: 'Contacto de prueba' },
                    { where: { id: conversacion.contacto_id } },
                )
                assert.equal(ficha.data.mensajes.length, 2)
                assert.equal(ficha.data.ventanaAbierta, true)
                const nota = await solicitar(`/conversaciones/${id}/nota`, token, 'PUT', {
                    nota: 'Seguimiento del candidato',
                })
                assert.equal(nota.data.nota, 'Seguimiento del candidato')
                assert.equal(
                    (await modelos.Conversacion.findByPk(id)).nota,
                    'Seguimiento del candidato',
                )
                assert.equal((await solicitar('/conversaciones?pagina=-1', token)).status, 400)
                assert.equal((await solicitar('/conversaciones/99999999', token)).status, 404)
            },
        )

        await contexto.test(
            'dos reclutadores no toman el chat simultaneamente y el bot queda pausado',
            async () => {
                const resultados = await Promise.all([
                    solicitar(`/conversaciones/${id}/estado`, token, 'PUT', { accion: 'tomar' }),
                    solicitar(`/conversaciones/${id}/estado`, otroToken, 'PUT', {
                        accion: 'tomar',
                    }),
                ])
                assert.deepEqual(resultados.map((resultado) => resultado.status).sort(), [200, 404])
                const conversacion = await modelos.Conversacion.findByPk(id)
                if (String(conversacion.usuario_id) !== String(usuario.id)) {
                    ;[token, otroToken] = [otroToken, token]
                }
                assert.equal((await entrada('en-humano')).idRespuesta, null)
                const reservadas = await modelos.Mensaje.findAll({
                    where: { conversacion_id: id, procesamiento: 'cancelado' },
                })
                assert.equal(reservadas.length, 1)
                assert.equal(await historial.reservarRespuesta(reservadas[0].id), false)
                assert.equal(
                    (
                        await solicitar(`/conversaciones/${id}/nota`, otroToken, 'PUT', {
                            nota: 'No autorizado',
                        })
                    ).status,
                    404,
                )
            },
        )

        await contexto.test(
            'el envio manual es idempotente y bloquea cambios de atencion durante el envio',
            async () => {
                const datos = { texto: 'Respuesta humana', solicitudId: randomUUID() }
                desbloquear = {}
                const iniciado = new Promise((resolve) => {
                    avisarEnvio = resolve
                })
                const primera = solicitar(`/conversaciones/${id}/mensajes`, token, 'POST', datos)
                await iniciado
                const repetida = await solicitar(
                    `/conversaciones/${id}/mensajes`,
                    token,
                    'POST',
                    datos,
                )
                assert.equal(repetida.status, 200)
                assert.equal(
                    (
                        await solicitar(`/conversaciones/${id}/estado`, token, 'PUT', {
                            accion: 'bot',
                        })
                    ).status,
                    409,
                )
                desbloquear.resolve()
                desbloquear = null
                avisarEnvio = null
                const enviada = await primera
                assert.equal(enviada.status, 200)
                assert.equal(envios, 1)
                const mensaje = await modelos.Mensaje.findByPk(enviada.data.mensajeId)
                assert.equal(mensaje.procesamiento, 'aceptado')
                assert.equal(
                    (await solicitar(`/conversaciones/${id}/mensajes`, token, 'POST', datos))
                        .status,
                    200,
                )
                assert.equal(envios, 1)
                assert.equal(
                    (
                        await solicitar(`/conversaciones/${id}/mensajes`, token, 'POST', {
                            ...datos,
                            texto: 'Otro contenido',
                        })
                    ).status,
                    409,
                )
                await historial.guardarEstado({
                    idNumeroEmpresa: '12345',
                    idMeta: mensaje.id_meta,
                    estado: 'leido',
                    fecha: new Date(),
                })
                assert.equal(
                    (await solicitar(`/conversaciones/${id}`, token)).data.mensajes.find(
                        (actual) => actual.id === String(mensaje.id),
                    ).entrega,
                    'leido',
                )
            },
        )

        await contexto.test(
            'rechazos, resultados inciertos y limite de 24 horas no provocan reenvios automaticos',
            async () => {
                fallo = Object.assign(new Error('Rechazo'), { estadoHttp: 401, codigoMeta: 190 })
                const datos = { texto: 'Prueba rechazada', solicitudId: randomUUID() }
                let resultado = await solicitar(
                    `/conversaciones/${id}/mensajes`,
                    token,
                    'POST',
                    datos,
                )
                assert.equal(resultado.data.conversacion.mensajes.at(-1).procesamiento, 'fallido')
                await solicitar(`/conversaciones/${id}/mensajes`, token, 'POST', datos)
                assert.equal(envios, 2)
                fallo = new Error('Timeout')
                resultado = await solicitar(`/conversaciones/${id}/mensajes`, token, 'POST', {
                    texto: 'Prueba incierta',
                    solicitudId: randomUUID(),
                })
                assert.equal(resultado.data.conversacion.mensajes.at(-1).procesamiento, 'incierto')
                fallo = null
                await modelos.Mensaje.update(
                    { fecha_meta: new Date(Date.now() - 25 * 3600000) },
                    { where: { conversacion_id: id, direccion: 'entrante' } },
                )
                assert.equal(
                    (
                        await solicitar(`/conversaciones/${id}/mensajes`, token, 'POST', {
                            texto: 'Fuera de ventana',
                            solicitudId: randomUUID(),
                        })
                    ).status,
                    409,
                )
                assert.equal(envios, 3)
            },
        )

        await contexto.test(
            'devolver al bot y resolver persisten el estado sin enviar mensajes externos',
            async () => {
                assert.equal(
                    (
                        await solicitar(`/conversaciones/${id}/estado`, token, 'PUT', {
                            accion: 'bot',
                        })
                    ).status,
                    200,
                )
                assert.equal((await modelos.SesionReclutamiento.findByPk(id)).paso, 'menu')
                assert.ok((await entrada('devuelta')).idRespuesta)
                assert.equal(
                    (
                        await solicitar(`/conversaciones/${id}/estado`, token, 'PUT', {
                            accion: 'resolver',
                        })
                    ).status,
                    200,
                )
                assert.equal((await entrada('cerrada')).idRespuesta, null)
                assert.equal(envios, 3)
            },
        )

        await contexto.test(
            'consulta paginada de mensajes y aislamiento del numero empresarial',
            async () => {
                await modelos.Mensaje.bulkCreate(
                    Array.from({ length: 105 }, (_, indice) => ({
                        conversacion_id: id,
                        direccion: 'entrante',
                        contenido: `Texto de prueba ${indice}`,
                        procesamiento: 'recibido',
                        fecha_meta: new Date(),
                    })),
                )
                const ficha = await solicitar(`/conversaciones/${id}`, token)
                assert.equal(ficha.data.mensajes.length, 100)
                assert.equal(ficha.data.hayAnteriores, true)
                const anteriores = await solicitar(
                    `/conversaciones/${id}?antes=${ficha.data.mensajes[0].id}`,
                    token,
                )
                assert.ok(anteriores.data.mensajes.length > 0)
                assert.equal(anteriores.data.hayAnteriores, false)
                const ids = new Set(ficha.data.mensajes.map((mensaje) => mensaje.id))
                assert.equal(
                    anteriores.data.mensajes.some((mensaje) => ids.has(mensaje.id)),
                    false,
                )
                const contacto = await modelos.Contacto.findOne()
                const ajena = await modelos.Conversacion.create({
                    contacto_id: contacto.id,
                    numero_empresa_id: 'otro_numero',
                    ultimo_mensaje_en: new Date(),
                })
                assert.equal((await solicitar(`/conversaciones/${ajena.id}`, token)).status, 404)
                assert.equal(
                    (await solicitar('/conversaciones?estado=resuelta', token)).data.conversaciones
                        .length,
                    1,
                )
            },
        )

        await contexto.test(
            'la ficha conserva la postulacion registrada despues de reiniciar el menu',
            async () => {
                const conversacion = await modelos.Conversacion.findByPk(id)
                const vacante = await modelos.Vacante.findOne()
                await modelos.Postulacion.create({
                    registro_id: randomUUID(),
                    contacto_id: conversacion.contacto_id,
                    conversacion_id: id,
                    vacante_id: vacante.id,
                    nombre: 'Postulacion confirmada',
                    ciudad: 'Ciudad registrada',
                    experiencia: 'Experiencia registrada',
                    disponibilidad: 'Inmediata',
                    consentimiento_en: new Date(),
                })
                await modelos.SesionReclutamiento.update(
                    { datos: {}, vacante_id: null, paso: 'vacante' },
                    { where: { conversacion_id: id } },
                )
                const ficha = await solicitar(`/conversaciones/${id}`, token)
                assert.equal(ficha.data.nombre, 'Postulacion confirmada')
                assert.equal(ficha.data.ciudad, 'Ciudad registrada')
                assert.equal(ficha.data.postulacion.estado, 'pendiente_revision')
                assert.equal(ficha.data.vacante, vacante.nombre)
            },
        )

        await contexto.test(
            'lecturas individuales persistentes sin perder entradas nuevas ni retroceder entre pestanas',
            async () => {
                // Ambos reclutadores pueden abrir esta conversacion sin asignar.
                await modelos.Conversacion.update(
                    { estado: 'humano', usuario_id: null },
                    { where: { id } },
                )
                const listar = async (acceso) => {
                    const respuesta = await solicitar('/conversaciones', acceso)
                    assert.equal(respuesta.status, 200)
                    return respuesta.data.conversaciones.find((chat) => chat.id === id)
                }
                const rutaLectura = `/conversaciones/${id}/lectura`
                assert.equal((await solicitar(rutaLectura, null, 'PUT', {})).status, 401)
                const inicial = await listar(token)
                assert.ok(inicial.sinLeer > 100)
                const ficha = await solicitar(`/conversaciones/${id}`, token)
                const ultimoId = ficha.data.mensajes.at(-1).id
                // Consultar o paginar datos no equivale a que el usuario los haya abierto.
                assert.equal((await listar(token)).sinLeer, inicial.sinLeer)

                assert.equal(
                    (
                        await solicitar(rutaLectura, token, 'PUT', {
                            hastaMensajeId: ultimoId,
                        })
                    ).status,
                    200,
                )
                assert.equal((await listar(token)).sinLeer, 0)
                assert.equal((await listar(otroToken)).sinLeer, inicial.sinLeer)

                await entrada('nueva-despues-de-leer')
                assert.equal((await listar(token)).sinLeer, 1)
                // Repetir una confirmacion antigua no consume el mensaje que llego despues.
                await solicitar(rutaLectura, token, 'PUT', { hastaMensajeId: ultimoId })
                assert.equal((await listar(token)).sinLeer, 1)
                const nuevaFicha = await solicitar(`/conversaciones/${id}`, token)
                const nuevoId = nuevaFicha.data.mensajes.at(-1).id
                const concurrentes = await Promise.all([
                    solicitar(rutaLectura, token, 'PUT', { hastaMensajeId: nuevoId }),
                    solicitar(rutaLectura, token, 'PUT', { hastaMensajeId: ultimoId }),
                ])
                assert.ok(concurrentes.every((respuesta) => respuesta.status === 200))
                assert.equal((await listar(token)).sinLeer, 0)
                const perfil = await solicitar('/usuarios/perfil', token)
                const lectura = await modelos.LecturaConversacion.findOne({
                    where: { usuario_id: perfil.data.id, conversacion_id: id },
                })
                assert.equal(String(lectura.ultimo_mensaje_id), nuevoId)
                const accesoNuevo = (await login(perfil.data.email)).data.token
                assert.equal((await listar(accesoNuevo)).sinLeer, 0)

                assert.equal(
                    (
                        await solicitar(rutaLectura, token, 'PUT', {
                            hastaMensajeId: '999999999999',
                        })
                    ).status,
                    400,
                )
                assert.equal((await solicitar(rutaLectura, token, 'PUT', {})).status, 400)
                const ajena = await modelos.Conversacion.findOne({
                    where: { numero_empresa_id: 'otro_numero' },
                })
                assert.equal(
                    (
                        await solicitar(`/conversaciones/${ajena.id}/lectura`, token, 'PUT', {
                            hastaMensajeId: nuevoId,
                        })
                    ).status,
                    404,
                )
                const mensajeAjeno = await modelos.Mensaje.create({
                    conversacion_id: ajena.id,
                    direccion: 'entrante',
                    contenido: 'Entrada de otra empresa',
                    procesamiento: 'recibido',
                })
                assert.equal(
                    (
                        await solicitar(rutaLectura, token, 'PUT', {
                            hastaMensajeId: String(mensajeAjeno.id),
                        })
                    ).status,
                    400,
                )
                const previo = (await listar(otroToken)).sinLeer
                await modelos.Mensaje.create({
                    conversacion_id: id,
                    direccion: 'saliente',
                    contenido: 'Respuesta del bot',
                    procesamiento: 'simulado',
                })
                assert.equal((await listar(otroToken)).sinLeer, previo)
            },
        )

        await contexto.test(
            'solo un administrador puede listar y crear usuarios con bcrypt',
            async () => {
                assert.equal((await solicitar('/usuarios')).status, 401)
                assert.equal((await solicitar('/usuarios', token)).status, 403)
                assert.equal(
                    (await solicitar('/usuarios', token, 'POST', { nombre: 'No permitido' }))
                        .status,
                    403,
                )

                await modelos.Usuario.create({
                    nombre: 'Admin de prueba',
                    email: 'admin@example.test',
                    rol: 'admin',
                    password_hash: hash,
                })
                const tokenAdmin = (await login('admin@example.test')).data.token
                const datos = {
                    nombre: '  Nueva Reclutadora  ',
                    email: '  NUEVA@example.test  ',
                    password: 'Clave de prueba temporal 2026',
                    rol: 'reclutador',
                    activo: false,
                    id: '999999',
                }
                const respuesta = await solicitar('/usuarios', tokenAdmin, 'POST', datos)
                assert.equal(respuesta.status, 201)
                assert.equal(respuesta.data.usuario.nombre, 'Nueva Reclutadora')
                assert.equal(respuesta.data.usuario.email, 'nueva@example.test')
                assert.equal(respuesta.data.usuario.activo, true)
                assert.notEqual(respuesta.data.usuario.id, '999999')
                assert.equal(respuesta.data.usuario.password_hash, undefined)
                assert.equal(respuesta.data.usuario.password, undefined)
                const nueva = await modelos.Usuario.findByPk(respuesta.data.usuario.id)
                assert.match(nueva.password_hash, /^\$2b\$12\$/)
                assert.equal(await nueva.verificarPassword(datos.password), true)
                assert.equal((await login('nueva@example.test')).status, 200)

                const lista = await solicitar('/usuarios?busqueda=Nueva&rol=reclutador', tokenAdmin)
                assert.equal(lista.status, 200)
                assert.equal(lista.data.usuarios.length, 1)
                assert.equal(lista.data.usuarios[0].password_hash, undefined)
                assert.equal(lista.data.usuarios[0].token, undefined)
                assert.ok(lista.data.resumen.administradores >= 1)
                assert.equal((await solicitar('/usuarios', tokenAdmin, 'POST', datos)).status, 409)
                assert.equal(
                    (
                        await solicitar('/usuarios', tokenAdmin, 'POST', {
                            ...datos,
                            email: 'otro@example.test',
                            rol: 'superadmin',
                        })
                    ).status,
                    400,
                )
                assert.equal(
                    (
                        await solicitar('/usuarios', tokenAdmin, 'POST', {
                            ...datos,
                            email: 'otro@example.test',
                            password: 'corta',
                        })
                    ).status,
                    400,
                )
                assert.equal(
                    (
                        await solicitar('/usuarios', tokenAdmin, 'POST', {
                            ...datos,
                            email: 'otro@example.test',
                            password: 'ñ'.repeat(37),
                        })
                    ).status,
                    400,
                )
                assert.equal((await solicitar('/usuarios?pagina=0', tokenAdmin)).status, 400)

                const simultaneos = await Promise.all([
                    solicitar('/usuarios', tokenAdmin, 'POST', {
                        ...datos,
                        email: 'simultaneo@example.test',
                    }),
                    solicitar('/usuarios', tokenAdmin, 'POST', {
                        ...datos,
                        email: 'simultaneo@example.test',
                    }),
                ])
                assert.deepEqual(simultaneos.map((actual) => actual.status).sort(), [201, 409])
            },
        )

        await contexto.test(
            'borrado definitivo autorizado, atomico, sin restauracion ni recreacion por reintentos',
            async () => {
                const programadorDb = await modelos.Usuario.create({
                    nombre: 'Programador de prueba',
                    email: 'programador@example.test',
                    rol: 'programador',
                    password_hash: hash,
                })
                const programador = (await login('programador@example.test')).data.token
                const admin = (await login('admin@example.test')).data.token
                const crear = (conversacionId = id) =>
                    solicitar('/eliminaciones', admin, 'POST', {
                        conversacionId,
                        tipo: 'definitiva',
                        motivo: 'Retirar datos del candidato de prueba',
                    })
                const decidir = (
                    solicitudId,
                    accion = 'eliminar',
                    acceso = programador,
                    confirmacion = 'ELIMINAR',
                ) =>
                    solicitar(`/eliminaciones/${solicitudId}`, acceso, 'PUT', {
                        accion,
                        motivo: 'Revision tecnica documentada',
                        confirmacion,
                    })
                const referencia = await modelos.Mensaje.findOne({ where: { conversacion_id: id } })
                const rutasProhibidas = [
                    ['/conversaciones', 'GET'],
                    [`/conversaciones/${id}`, 'GET'],
                    [`/conversaciones/${id}?antes=${referencia.id}`, 'GET'],
                    [
                        `/conversaciones/${id}/lectura`,
                        'PUT',
                        { hastaMensajeId: String(referencia.id) },
                    ],
                    [`/conversaciones/${id}/nota`, 'PUT', { nota: 'No permitida' }],
                    [`/conversaciones/${id}/estado`, 'PUT', { accion: 'tomar' }],
                    [
                        `/conversaciones/${id}/mensajes`,
                        'POST',
                        { texto: 'No permitido', solicitudId: randomUUID() },
                    ],
                    ['/usuarios', 'GET'],
                ]
                for (const [ruta, metodo, cuerpo] of rutasProhibidas) {
                    assert.equal((await solicitar(ruta, programador, metodo, cuerpo)).status, 403)
                }
                assert.equal(
                    await modelos.LecturaConversacion.count({
                        where: { usuario_id: programadorDb.id },
                    }),
                    0,
                )
                assert.equal((await solicitar('/eliminaciones')).status, 401)
                assert.equal((await solicitar('/eliminaciones', token)).status, 403)
                assert.equal((await solicitar('/eliminaciones', programador)).status, 200)
                assert.equal(
                    (
                        await solicitar('/eliminaciones', programador, 'POST', {
                            conversacionId: id,
                            tipo: 'definitiva',
                            motivo: 'No puede autorizarse a si mismo',
                        })
                    ).status,
                    403,
                )
                assert.equal(
                    (
                        await solicitar('/usuarios', admin, 'POST', {
                            nombre: 'Escalada no permitida',
                            email: 'escalada@example.test',
                            password: 'Clave de prueba temporal 2026',
                            rol: 'programador',
                        })
                    ).status,
                    400,
                )
                assert.equal(
                    (
                        await solicitar('/eliminaciones', admin, 'POST', {
                            conversacionId: id,
                            motivo: 'Cliente anterior sin autorizacion definitiva',
                        })
                    ).status,
                    400,
                )
                const chat = await modelos.Conversacion.findByPk(id)
                const contactoId = chat.contacto_id
                const ajena = await modelos.Conversacion.findOne({
                    where: { numero_empresa_id: 'otro_numero' },
                })
                assert.equal((await crear(String(ajena.id))).status, 404)
                const perfilAdmin = (await solicitar('/usuarios/perfil', admin)).data
                const anterior = await modelos.SolicitudEliminacion.create({
                    conversacion_id: id,
                    solicitante_id: perfilAdmin.id,
                    numero_empresa_id: '12345',
                    tipo: 'recuperable',
                    motivo: 'Autorizacion anterior con nombre del candidato',
                })
                assert.equal((await decidir(String(anterior.id))).status, 409)
                assert.ok(await modelos.Conversacion.findByPk(id))
                const duplicadas = await Promise.all([crear(), crear()])
                assert.deepEqual(duplicadas.map((respuesta) => respuesta.status).sort(), [201, 409])
                const solicitudId = duplicadas.find((respuesta) => respuesta.status === 201).data.id
                assert.equal((await decidir(solicitudId, 'eliminar', admin)).status, 403)
                assert.equal((await decidir(solicitudId, 'eliminar', token)).status, 403)
                assert.equal((await decidir(solicitudId, 'restaurar')).status, 400)
                assert.equal((await decidir(solicitudId, 'eliminar', programador, '')).status, 400)

                const enviando = await modelos.Mensaje.create({
                    conversacion_id: id,
                    direccion: 'saliente',
                    contenido: 'Envio activo',
                    procesamiento: 'enviando',
                })
                assert.equal((await decidir(solicitudId)).status, 409)
                await enviando.update({
                    procesamiento: 'simulado',
                    id_meta: 'wamid.eliminacion.salida',
                })
                await historial.guardarEstado({
                    idNumeroEmpresa: '12345',
                    idMeta: enviando.id_meta,
                    estado: 'entregado',
                    fecha: new Date(),
                })
                assert.ok(
                    await modelos.EventoEntrega.count({ where: { id_meta: enviando.id_meta } }),
                )
                const mensajesAntes = await modelos.Mensaje.count({
                    where: { conversacion_id: id },
                })
                const fallo = contexto.mock.method(modelos.Mensaje, 'destroy', async () => {
                    throw new Error('Fallo simulado de borrado')
                })
                try {
                    assert.equal((await decidir(solicitudId)).status, 500)
                } finally {
                    fallo.mock.restore()
                }
                assert.ok(await modelos.Conversacion.findByPk(id))
                assert.equal(
                    await modelos.Mensaje.count({ where: { conversacion_id: id } }),
                    mensajesAntes,
                )
                assert.ok(await modelos.SesionReclutamiento.findByPk(id))
                assert.ok(await modelos.Postulacion.count({ where: { conversacion_id: id } }))
                assert.equal(
                    (await modelos.SolicitudEliminacion.findByPk(solicitudId)).estado,
                    'pendiente',
                )
                assert.equal(await modelos.HuellaMensajeEliminado.count(), 0)

                const ejecuciones = await Promise.all([decidir(solicitudId), decidir(solicitudId)])
                assert.deepEqual(
                    ejecuciones.map((respuesta) => respuesta.status).sort(),
                    [200, 409],
                )
                assert.equal(await modelos.Conversacion.findByPk(id), null)
                for (const modelo of [
                    modelos.Mensaje,
                    modelos.Postulacion,
                    modelos.SesionReclutamiento,
                    modelos.LecturaConversacion,
                ]) {
                    assert.equal(await modelo.count({ where: { conversacion_id: id } }), 0)
                }
                assert.equal(
                    await modelos.EventoEntrega.count({ where: { id_meta: enviando.id_meta } }),
                    0,
                )
                assert.ok(
                    await modelos.Contacto.findByPk(contactoId),
                    'Contacto compartido con otra empresa conservado',
                )
                assert.ok(await modelos.Conversacion.findByPk(ajena.id))
                assert.equal((await solicitar(`/conversaciones/${id}`, admin)).status, 404)
                const auditada = await modelos.SolicitudEliminacion.findByPk(solicitudId)
                assert.equal(auditada.conversacion_id, null)
                assert.equal(auditada.estado, 'ejecutada')
                const listado = await solicitar('/eliminaciones?estado=ejecutada', programador)
                assert.equal(listado.status, 200)
                const registro = listado.data.solicitudes.find((fila) => fila.id === solicitudId)
                assert.equal(registro.conversacion.id, null)
                assert.equal(registro.conversacion.telefono, '')
                assert.deepEqual(
                    registro.eventos.map((evento) => evento.accion),
                    ['solicitada', 'eliminada'],
                )
                assert.equal(registro.eventos[1].actor, 'Programador de prueba')
                assert.equal(
                    (await modelos.SolicitudEliminacion.findByPk(anterior.id)).estado,
                    'rechazada',
                )
                assert.equal((await decidir(solicitudId, 'restaurar')).status, 400)

                await entrada('primera')
                assert.equal(
                    await modelos.Conversacion.count({ where: { numero_empresa_id: '12345' } }),
                    0,
                )
                await historial.guardarEstado({
                    idNumeroEmpresa: '12345',
                    idMeta: enviando.id_meta,
                    estado: 'leido',
                    fecha: new Date(),
                })
                assert.equal(
                    await modelos.EventoEntrega.count({ where: { id_meta: enviando.id_meta } }),
                    0,
                )
                await entrada('mensaje-real-nuevo')
                const nueva = await modelos.Conversacion.findOne({
                    where: { numero_empresa_id: '12345' },
                })
                assert.notEqual(String(nueva.id), id)
                assert.equal(
                    await modelos.Postulacion.count({ where: { conversacion_id: nueva.id } }),
                    0,
                )

                const otroTelefono = '525555555589'
                await historial.guardarEntrada({
                    telefono: otroTelefono,
                    nombre: 'Contacto independiente',
                    idNumeroEmpresa: '12345',
                    idMeta: 'wamid.independiente.entrada',
                    texto: 'Hola',
                    fecha: new Date(),
                    respuesta: null,
                })
                const contactoSolo = await modelos.Contacto.findOne({
                    where: { telefono: otroTelefono },
                })
                const chatSolo = await modelos.Conversacion.findOne({
                    where: { contacto_id: contactoSolo.id },
                })
                // Un chat archivado por el flujo anterior tambien exige una nueva autorizacion.
                await chatSolo.update({ eliminado_en: new Date(), estado: 'cerrada' })
                const solicitudSolo = await crear(String(chatSolo.id))
                assert.equal(solicitudSolo.status, 201)
                assert.equal((await decidir(solicitudSolo.data.id)).status, 200)
                assert.equal(await modelos.Contacto.findByPk(contactoSolo.id), null)
                await historial.guardarEntrada({
                    telefono: otroTelefono,
                    nombre: 'Contacto independiente',
                    idNumeroEmpresa: '12345',
                    idMeta: 'wamid.independiente.entrada',
                    texto: 'Hola',
                    fecha: new Date(),
                    respuesta: null,
                })
                assert.equal(
                    await modelos.Contacto.findOne({ where: { telefono: otroTelefono } }),
                    null,
                )
                assert.ok(await modelos.Conversacion.findByPk(ajena.id))
                const rechazo = await crear(String(nueva.id))
                assert.equal((await decidir(rechazo.data.id, 'rechazar')).status, 200)
                assert.ok(await modelos.Conversacion.findByPk(nueva.id))
            },
        )

        await contexto.test(
            'indicadores privados, ciclos idempotentes y primer tiempo humano aceptado',
            async () => {
                const tokenAdmin = (await login('admin@example.test')).data.token
                const tokenUno = (await login('uno@example.test')).data.token
                const tokenDos = (await login('dos@example.test')).data.token
                const tokenProgramador = (await login('programador@example.test')).data.token
                const uno = await modelos.Usuario.findOne({ where: { email: 'uno@example.test' } })
                const dos = await modelos.Usuario.findOne({ where: { email: 'dos@example.test' } })
                const actor = { id: String(uno.id), rol: 'reclutador' }
                const { default: PanelService } = await import('../services/PanelService.js')
                const panel = new PanelService({ conexion, modelos, configuracion, cliente })
                const contacto = await modelos.Contacto.create({ telefono: '525555555590' })
                const chat = await modelos.Conversacion.create({
                    contacto_id: contacto.id,
                    numero_empresa_id: '12345',
                    ultimo_mensaje_en: new Date(),
                    estado: 'bot',
                })
                const idChat = String(chat.id)
                // La derivacion real del flujo registra una solicitud una sola vez frente a reentregas.
                const resolverRespuesta = async ({ conversacion, transaccion }) => {
                    await conversacion.update({ estado: 'humano' }, { transaction: transaccion })
                    return { texto: 'Atencion humana', esAcuseDerivacion: true }
                }
                const datosEntrada = {
                    telefono: contacto.telefono,
                    nombre: null,
                    idNumeroEmpresa: '12345',
                    idMeta: 'wamid.indicador.entrada',
                    texto: 'reclutador',
                    fecha: new Date(),
                    resolverRespuesta,
                }
                await historial.guardarEntrada(datosEntrada)
                await historial.guardarEntrada(datosEntrada)
                assert.equal(
                    await modelos.EventoAtencion.count({
                        where: { conversacion_id: chat.id, accion: 'solicitud' },
                    }),
                    1,
                )
                const solicitud = await modelos.EventoAtencion.findOne({
                    where: { conversacion_id: chat.id, accion: 'solicitud' },
                })
                await modelos.EventoAtencion.update(
                    { creado_en: new Date(Date.now() - 120000) },
                    { where: { id: solicitud.id } },
                )
                await panel.cambiarEstado(idChat, actor, 'tomar')
                await panel.cambiarEstado(idChat, actor, 'tomar')
                assert.equal(
                    await modelos.EventoAtencion.count({
                        where: { conversacion_id: chat.id, accion: 'tomar' },
                    }),
                    1,
                )
                const antesDeEnviar = (
                    await solicitar(`/indicadores?usuarioId=${uno.id}`, tokenAdmin)
                ).data.resumen
                const primero = await panel.enviar(idChat, actor, {
                    texto: 'Respuesta',
                    solicitudId: randomUUID(),
                })
                assert.ok(primero.mensajeId)
                const primera = await modelos.EventoAtencion.findOne({
                    where: { mensaje_id: primero.mensajeId },
                })
                assert.ok(Number(primera.primera_respuesta_segundos) >= 120)
                await historial.confirmarEnvio(primero.mensajeId, { id: 'wamid.repetido' })
                assert.equal(
                    await modelos.EventoAtencion.count({
                        where: { mensaje_id: primero.mensajeId },
                    }),
                    1,
                )
                await panel.enviar(idChat, actor, {
                    texto: 'Otra respuesta',
                    solicitudId: randomUUID(),
                })
                const despuesDeEnviar = (
                    await solicitar(`/indicadores?usuarioId=${uno.id}`, tokenAdmin)
                ).data.resumen
                assert.equal(despuesDeEnviar.atendidas, antesDeEnviar.atendidas + 1)
                assert.equal(despuesDeEnviar.mensajesEnviados, antesDeEnviar.mensajesEnviados + 2)
                assert.equal(
                    await modelos.EventoAtencion.count({
                        where: {
                            conversacion_id: chat.id,
                            primera_respuesta_segundos: {
                                [(await import('sequelize')).Op.ne]: null,
                            },
                        },
                    }),
                    1,
                )
                const consulta = `/indicadores?usuarioId=${uno.id}`
                assert.equal((await solicitar('/indicadores')).status, 401)
                assert.equal((await solicitar('/indicadores', tokenProgramador)).status, 403)
                assert.equal((await solicitar(consulta, tokenDos)).status, 200)
                const equipoReclutador = await solicitar('/indicadores', tokenUno)
                const equipoAdmin = await solicitar('/indicadores', tokenAdmin)
                assert.equal(equipoReclutador.status, 200)
                assert.ok(equipoReclutador.data.equipo.length > 1)
                for (const campo of ['equipo', 'usuarios', 'resumen', 'actividadDiaria']) {
                    assert.deepEqual(equipoReclutador.data[campo], equipoAdmin.data[campo])
                }
                const previo = (await solicitar(consulta, tokenAdmin)).data.resumen
                assert.ok(previo.atendidas >= 1)
                assert.ok(previo.pendientes >= 1)
                await Promise.all([
                    panel.cambiarEstado(idChat, actor, 'resolver'),
                    panel.cambiarEstado(idChat, actor, 'resolver'),
                ])
                const posterior = (await solicitar(consulta, tokenAdmin)).data.resumen
                assert.equal(posterior.cierres, previo.cierres + 1)
                assert.equal(posterior.pendientes, previo.pendientes - 1)
                assert.equal(posterior.atendidas, previo.atendidas)
                assert.equal(
                    await modelos.EventoAtencion.count({
                        where: { conversacion_id: chat.id, accion: 'resolver' },
                    }),
                    1,
                )
                // Una transferencia no cambia quien atendio ni quien hizo el cierre anterior.
                // El autor del cierre reabre y libera antes de que otro reclutador la tome.
                await panel.cambiarEstado(idChat, actor, 'liberar')
                await panel.cambiarEstado(
                    idChat,
                    { id: String(dos.id), rol: 'reclutador' },
                    'tomar',
                )
                assert.equal(
                    (await solicitar(consulta, tokenAdmin)).data.resumen.cierres,
                    posterior.cierres,
                )
                const ajena = await modelos.Conversacion.create({
                    contacto_id: contacto.id,
                    numero_empresa_id: 'otra-empresa',
                    ultimo_mensaje_en: new Date(),
                })
                await modelos.EventoAtencion.create({
                    conversacion_id: ajena.id,
                    usuario_id: uno.id,
                    accion: 'resolver',
                })
                assert.equal(
                    (await solicitar(consulta, tokenAdmin)).data.resumen.cierres,
                    posterior.cierres,
                )
                assert.equal(
                    (await solicitar('/indicadores?desde=2026-02-30', tokenAdmin)).status,
                    400,
                )
                assert.equal(
                    (await solicitar('/indicadores?usuarioId=abc', tokenAdmin)).status,
                    400,
                )
                const vacio = await solicitar(
                    `${consulta}&desde=2025-01-01&hasta=2025-01-01`,
                    tokenAdmin,
                )
                assert.equal(vacio.status, 200)
                assert.equal(vacio.data.resumen.atendidas, 0)
                assert.equal(vacio.data.resumen.primeraRespuestaSegundos, null)
                // Las pruebas simuladas y los rechazos no producen eventos de respuesta.
                const mensajeSimulado = await modelos.Mensaje.create({
                    conversacion_id: chat.id,
                    usuario_id: dos.id,
                    contenido: 'Simulado',
                    direccion: 'saliente',
                    procesamiento: 'enviando',
                })
                await historial.confirmarEnvio(mensajeSimulado.id, { simulado: true })
                assert.equal(
                    await modelos.EventoAtencion.count({
                        where: { mensaje_id: mensajeSimulado.id },
                    }),
                    0,
                )
                const mensajeFallido = await modelos.Mensaje.create({
                    conversacion_id: chat.id,
                    usuario_id: dos.id,
                    contenido: 'Fallido',
                    direccion: 'saliente',
                    procesamiento: 'enviando',
                })
                await historial.registrarFallo(mensajeFallido.id, { estadoHttp: 400 })
                assert.equal(
                    await modelos.EventoAtencion.count({
                        where: { mensaje_id: mensajeFallido.id },
                    }),
                    0,
                )
                await modelos.EventoAtencion.bulkCreate([
                    {
                        conversacion_id: chat.id,
                        usuario_id: uno.id,
                        accion: 'resolver',
                        creado_en: new Date('2024-02-01T05:59:59.999Z'),
                    },
                    {
                        conversacion_id: chat.id,
                        usuario_id: uno.id,
                        accion: 'resolver',
                        creado_en: new Date('2024-02-01T06:00:00.000Z'),
                    },
                    {
                        conversacion_id: chat.id,
                        usuario_id: uno.id,
                        accion: 'resolver',
                        creado_en: new Date('2024-03-01T05:59:59.999Z'),
                    },
                    {
                        conversacion_id: chat.id,
                        usuario_id: uno.id,
                        accion: 'resolver',
                        creado_en: new Date('2024-03-01T06:00:00.000Z'),
                    },
                ])
                const mensual = await solicitar(`${consulta}&mes=2024-02`, tokenAdmin)
                await modelos.EventoAtencion.bulkCreate(
                    [
                        '2024-02-01T05:59:59.999Z',
                        '2024-02-01T06:00:00.000Z',
                        '2024-03-01T05:59:59.999Z',
                        '2024-03-01T06:00:00.000Z',
                    ].map((fecha) => ({
                        conversacion_id: chat.id,
                        usuario_id: uno.id,
                        accion: 'respuesta',
                        creado_en: new Date(fecha),
                    })),
                )
                const respuestasMensuales = await solicitar(`${consulta}&mes=2024-02`, tokenAdmin)
                assert.equal(respuestasMensuales.data.resumen.mensajesEnviados, 2)
                assert.equal(respuestasMensuales.data.resumen.atendidas, 1)
                assert.equal(respuestasMensuales.data.actividadDiaria.length, 29)
                assert.equal(respuestasMensuales.data.actividadDiaria[0].atendidas, 1)
                assert.equal(respuestasMensuales.data.actividadDiaria[28].atendidas, 1)
                assert.equal(respuestasMensuales.data.actividadDiaria[1].atendidas, 0)
                // El mismo chat atendido por dos personas sigue contando una vez por dia en el equipo.
                await modelos.EventoAtencion.create({
                    conversacion_id: chat.id,
                    usuario_id: dos.id,
                    accion: 'respuesta',
                    creado_en: new Date('2024-02-01T06:00:00.000Z'),
                })
                await modelos.EventoAtencion.create({
                    conversacion_id: ajena.id,
                    usuario_id: uno.id,
                    accion: 'respuesta',
                    creado_en: new Date('2024-02-01T06:00:00.000Z'),
                })
                const graficaEquipo = await solicitar('/indicadores?mes=2024-02', tokenAdmin)
                assert.equal(graficaEquipo.data.actividadDiaria[0].atendidas, 1)
                const graficaReclutador = await solicitar('/indicadores?mes=2024-02', tokenDos)
                for (const campo of ['equipo', 'usuarios', 'resumen', 'actividadDiaria']) {
                    assert.deepEqual(graficaReclutador.data[campo], graficaEquipo.data[campo])
                }
                const graficaIndividual = await solicitar(
                    `/indicadores?mes=2024-02&usuarioId=${dos.id}`,
                    tokenDos,
                )
                assert.equal(graficaIndividual.data.actividadDiaria[0].atendidas, 1)
                assert.equal(graficaIndividual.data.actividadDiaria[28].atendidas, 0)
                // El bot cuenta chats distintos por dia, incluso despues de derivarlos a humano.
                const contactoBot = await modelos.Contacto.create({ telefono: '525555555591' })
                const chatBot = await modelos.Conversacion.create({
                    contacto_id: contactoBot.id,
                    numero_empresa_id: '12345',
                    ultimo_mensaje_en: new Date(),
                    estado: 'humano',
                    usuario_id: uno.id,
                })
                const contactoEliminado = await modelos.Contacto.create({
                    telefono: '525555555592',
                })
                const chatEliminado = await modelos.Conversacion.create({
                    contacto_id: contactoEliminado.id,
                    numero_empresa_id: '12345',
                    ultimo_mensaje_en: new Date(),
                    eliminado_en: new Date(),
                })
                const mensajeBot = {
                    conversacion_id: chatBot.id,
                    direccion: 'saliente',
                    contenido: 'Respuesta de prueba de indicadores',
                    procesamiento: 'aceptado',
                    usuario_id: null,
                    creado_en: new Date('2024-02-01T06:00:00.000Z'),
                }
                await modelos.Mensaje.bulkCreate([
                    mensajeBot,
                    { ...mensajeBot, creado_en: new Date('2024-02-01T07:00:00.000Z') },
                    { ...mensajeBot, conversacion_id: chat.id },
                    { ...mensajeBot, creado_en: new Date('2024-03-01T05:59:59.999Z') },
                    { ...mensajeBot, creado_en: new Date('2024-02-01T05:59:59.999Z') },
                    { ...mensajeBot, creado_en: new Date('2024-03-01T06:00:00.000Z') },
                    ...[
                        'fallido',
                        'incierto',
                        'pendiente',
                        'enviando',
                        'simulado',
                        'cancelado',
                    ].map((procesamiento) => ({
                        ...mensajeBot,
                        procesamiento,
                        creado_en: new Date('2024-02-02T06:00:00.000Z'),
                    })),
                    ...[
                        { direccion: 'entrante' },
                        { usuario_id: uno.id },
                        { estado_entrega: 'fallido' },
                        { conversacion_id: ajena.id },
                        { conversacion_id: chatEliminado.id },
                    ].map((cambios) => ({
                        ...mensajeBot,
                        ...cambios,
                        creado_en: new Date('2024-02-02T06:00:00.000Z'),
                    })),
                ])
                const actividadBot = await solicitar('/indicadores?mes=2024-02', tokenAdmin)
                assert.equal(actividadBot.status, 200)
                assert.equal(actividadBot.data.actividadDiariaBot.length, 29)
                assert.equal(actividadBot.data.actividadDiariaBot[0].atendidas, 2)
                assert.equal(actividadBot.data.actividadDiariaBot[1].atendidas, 0)
                assert.equal(actividadBot.data.actividadDiariaBot[28].atendidas, 1)
                const botReclutador = await solicitar(
                    `/indicadores?mes=2024-02&usuarioId=${dos.id}`,
                    tokenDos,
                )
                assert.deepEqual(
                    botReclutador.data.actividadDiariaBot,
                    actividadBot.data.actividadDiariaBot,
                )
                await chatBot.update({ estado: 'cerrada' })
                assert.equal(mensual.status, 200)
                assert.equal(mensual.data.mes, '2024-02')
                assert.equal(mensual.data.desde, '2024-02-01')
                assert.equal(mensual.data.hasta, '2024-02-29')
                assert.equal(mensual.data.resumen.cierres, 2)
                assert.equal(
                    (await solicitar(`${consulta}&mes=2024-01`, tokenAdmin)).data.resumen.cierres,
                    1,
                )
                assert.equal(
                    (await solicitar(`${consulta}&mes=2024-03`, tokenAdmin)).data.resumen.cierres,
                    1,
                )
                assert.equal((await solicitar('/indicadores?mes=2024-13', tokenAdmin)).status, 400)
                const filtroOtroIntegrante = await solicitar(`${consulta}&mes=2024-02`, tokenDos)
                assert.equal(filtroOtroIntegrante.status, 200)
                assert.deepEqual(filtroOtroIntegrante.data.equipo, respuestasMensuales.data.equipo)
                assert.deepEqual(
                    filtroOtroIntegrante.data.actividadDiaria,
                    respuestasMensuales.data.actividadDiaria,
                )
                assert.equal(
                    (await solicitar('/indicadores?usuarioId=999999999', tokenDos)).status,
                    404,
                )
                assert.equal((await solicitar('/indicadores?usuarioId=abc', tokenDos)).status, 400)
                const solicitudBorrado = await solicitar('/eliminaciones', tokenAdmin, 'POST', {
                    conversacionId: idChat,
                    tipo: 'definitiva',
                    motivo: 'Borrado de prueba autorizado',
                })
                assert.equal(solicitudBorrado.status, 201)
                const borrado = await solicitar(
                    `/eliminaciones/${solicitudBorrado.data.id}`,
                    tokenProgramador,
                    'PUT',
                    {
                        accion: 'eliminar',
                        motivo: 'Autorizacion de prueba recibida',
                        confirmacion: 'ELIMINAR',
                    },
                )
                assert.equal(borrado.status, 200)
                assert.equal(
                    await modelos.EventoAtencion.count({ where: { conversacion_id: chat.id } }),
                    0,
                )
            },
        )
        await contexto.test(
            'reclutadores solo ven sus bandejas y el ultimo cierre propio; admin conserva acceso total',
            async () => {
                const uno = await modelos.Usuario.findOne({ where: { email: 'uno@example.test' } })
                const dos = await modelos.Usuario.findOne({ where: { email: 'dos@example.test' } })
                const accesoUno = (await login('uno@example.test')).data.token
                const accesoDos = (await login('dos@example.test')).data.token
                const accesoAdmin = (await login('admin@example.test')).data.token
                const casos = [
                    ['libre', 'humano', null],
                    ['propio', 'humano', uno.id],
                    ['ajeno', 'humano', dos.id],
                    ['bot', 'bot', null],
                    ['cerrado_propio', 'cerrada', null],
                    ['cerrado_ajeno', 'cerrada', null],
                    ['cerrado_sin_autor', 'cerrada', null],
                ]
                const chats = {}
                for (const [indice, [clave, estado, responsable]] of casos.entries()) {
                    const contacto = await modelos.Contacto.create({
                        telefono: `PERMISOS-${indice}`,
                        nombre: `Permisos ${clave}`,
                    })
                    chats[clave] = await modelos.Conversacion.create({
                        contacto_id: contacto.id,
                        numero_empresa_id: '12345',
                        estado,
                        usuario_id: responsable,
                        ultimo_mensaje_en: new Date(),
                    })
                }
                for (const [clave, autor] of [
                    ['cerrado_propio', uno],
                    ['cerrado_ajeno', uno],
                    ['cerrado_ajeno', dos],
                ]) {
                    await modelos.EventoAtencion.create({
                        conversacion_id: chats[clave].id,
                        usuario_id: autor.id,
                        accion: 'resolver',
                    })
                }
                assert.equal(
                    (await solicitar('/conversaciones?estado=todas', accesoUno)).status,
                    403,
                )
                const predeterminada = await solicitar(
                    '/conversaciones?busqueda=Permisos',
                    accesoUno,
                )
                assert.equal(predeterminada.status, 200)
                assert.deepEqual(
                    predeterminada.data.conversaciones.map((chat) => chat.id),
                    [String(chats.libre.id)],
                )
                assert.equal(Object.hasOwn(predeterminada.data.conteos, 'todas'), false)
                for (const [estado, clave] of [
                    ['sin_asignar', 'libre'],
                    ['mia', 'propio'],
                    ['bot', 'bot'],
                    ['resuelta', 'cerrado_propio'],
                ]) {
                    const lista = await solicitar(
                        `/conversaciones?estado=${estado}&busqueda=Permisos`,
                        accesoUno,
                    )
                    assert.equal(lista.status, 200)
                    assert.deepEqual(
                        lista.data.conversaciones.map((chat) => chat.id),
                        [String(chats[clave].id)],
                    )
                    assert.equal(
                        (await solicitar(`/conversaciones/${chats[clave].id}`, accesoUno)).status,
                        200,
                    )
                }
                const resueltasDos = await solicitar(
                    '/conversaciones?estado=resuelta&busqueda=Permisos',
                    accesoDos,
                )
                assert.deepEqual(
                    resueltasDos.data.conversaciones.map((chat) => chat.id),
                    [String(chats.cerrado_ajeno.id)],
                )
                const mensaje = await modelos.Mensaje.create({
                    conversacion_id: chats.ajeno.id,
                    direccion: 'entrante',
                    contenido: 'Entrada privada',
                    procesamiento: 'recibido',
                    fecha_meta: new Date(),
                })
                for (const clave of ['ajeno', 'cerrado_ajeno', 'cerrado_sin_autor']) {
                    const ruta = `/conversaciones/${chats[clave].id}`
                    assert.equal((await solicitar(ruta, accesoUno)).status, 404)
                    assert.equal(
                        (await solicitar(`${ruta}?antes=${mensaje.id}`, accesoUno)).status,
                        404,
                    )
                    assert.equal(
                        (
                            await solicitar(`${ruta}/nota`, accesoUno, 'PUT', {
                                nota: 'No autorizada',
                            })
                        ).status,
                        404,
                    )
                    assert.equal(
                        (
                            await solicitar(`${ruta}/lectura`, accesoUno, 'PUT', {
                                hastaMensajeId: String(mensaje.id),
                            })
                        ).status,
                        404,
                    )
                    assert.equal(
                        (await solicitar(`${ruta}/estado`, accesoUno, 'PUT', { accion: 'tomar' }))
                            .status,
                        404,
                    )
                    assert.equal(
                        (
                            await solicitar(`${ruta}/mensajes`, accesoUno, 'POST', {
                                texto: 'No autorizado',
                                solicitudId: randomUUID(),
                            })
                        ).status,
                        404,
                    )
                    assert.equal((await solicitar(ruta, accesoAdmin)).status, 200)
                }
                assert.equal(
                    await modelos.LecturaConversacion.count({
                        where: { conversacion_id: chats.ajeno.id },
                    }),
                    0,
                )
                assert.equal((await modelos.Conversacion.findByPk(chats.ajeno.id)).nota, null)
                const todas = await solicitar(
                    '/conversaciones?estado=todas&busqueda=Permisos',
                    accesoAdmin,
                )
                assert.equal(todas.status, 200)
                assert.equal(todas.data.conversaciones.length, casos.length)
                // Un nuevo cierre por otra persona revoca el acceso al ciclo anterior.
                assert.equal(
                    (
                        await solicitar(
                            `/conversaciones/${chats.cerrado_propio.id}/estado`,
                            accesoAdmin,
                            'PUT',
                            { accion: 'tomar' },
                        )
                    ).status,
                    200,
                )
                assert.equal(
                    (
                        await solicitar(
                            `/conversaciones/${chats.cerrado_propio.id}/estado`,
                            accesoAdmin,
                            'PUT',
                            { accion: 'resolver' },
                        )
                    ).status,
                    200,
                )
                assert.equal(
                    (await solicitar(`/conversaciones/${chats.cerrado_propio.id}`, accesoUno))
                        .status,
                    404,
                )
            },
        )
        await contexto.test(
            'reporte de atencion paginado y Excel con permisos individuales y filtros compartidos',
            async () => {
                const accesoAdmin = (await login('admin@example.test')).data.token
                const accesoUno = (await login('uno@example.test')).data.token
                const accesoProgramador = (await login('programador@example.test')).data.token
                const uno = await modelos.Usuario.findOne({ where: { email: 'uno@example.test' } })
                const dos = await modelos.Usuario.findOne({ where: { email: 'dos@example.test' } })
                const vacantes = await modelos.Vacante.findAll({ order: [['id', 'ASC']] })
                const chats = []
                for (let indice = 0; indice < 30; indice++) {
                    const autor = indice % 2 ? dos : uno
                    const contacto = await modelos.Contacto.create({
                        telefono: `REPORTE-${indice}`,
                        nombre: indice === 0 ? '=1+1' : `Reporte candidato ${indice}`,
                    })
                    const chat = await modelos.Conversacion.create({
                        contacto_id: contacto.id,
                        numero_empresa_id: '12345',
                        estado: 'humano',
                        usuario_id: autor.id,
                        ultimo_mensaje_en: new Date('2020-04-10T12:00:00Z'),
                    })
                    chats.push(chat)
                    if (indice === 29) {
                        await modelos.Postulacion.create({
                            registro_id: randomUUID(),
                            contacto_id: contacto.id,
                            conversacion_id: chat.id,
                            vacante_id: vacantes[1].id,
                            nombre: contacto.nombre,
                            ciudad: 'Ciudad',
                            experiencia: 'Experiencia',
                            disponibilidad: 'Inmediata',
                            consentimiento_en: new Date('2020-04-10T12:00:00Z'),
                        })
                    } else {
                        await modelos.SesionReclutamiento.create({
                            conversacion_id: chat.id,
                            vacante_id: vacantes[indice % 2].id,
                            paso: 'humano',
                            datos: {},
                        })
                    }
                    await modelos.EventoAtencion.create({
                        conversacion_id: chat.id,
                        usuario_id: autor.id,
                        accion: 'respuesta',
                        primera_respuesta_segundos: 60 + indice,
                        creado_en: new Date('2020-04-10T12:00:00Z'),
                    })
                }
                await modelos.EventoAtencion.bulkCreate([
                    {
                        conversacion_id: chats[0].id,
                        usuario_id: uno.id,
                        accion: 'respuesta',
                        primera_respuesta_segundos: 5,
                        creado_en: new Date('2020-04-11T12:00:00Z'),
                    },
                    {
                        conversacion_id: chats[0].id,
                        usuario_id: uno.id,
                        accion: 'resolver',
                        creado_en: new Date('2020-04-12T18:00:00Z'),
                    },
                    {
                        conversacion_id: chats[0].id,
                        usuario_id: uno.id,
                        accion: 'resolver',
                        creado_en: new Date('2020-05-01T06:00:00Z'),
                    },
                ])
                const ruta = '/indicadores/reporte-atencion?mes=2020-04'
                assert.equal((await solicitar(ruta)).status, 401)
                assert.equal((await solicitar(ruta, accesoProgramador)).status, 403)
                const reporte = await solicitar(ruta, accesoAdmin)
                assert.equal(reporte.status, 200)
                assert.equal(reporte.data.total, 30)
                assert.equal(reporte.data.filas.length, 25)
                const segundo = await solicitar(`${ruta}&pagina=2`, accesoAdmin)
                assert.equal(segundo.data.filas.length, 5)
                assert.equal(
                    new Set([...reporte.data.filas, ...segundo.data.filas].map((fila) => fila.id))
                        .size,
                    30,
                )
                const primero = reporte.data.filas.find((fila) => fila.candidato === '=1+1')
                assert.equal(primero.primeraRespuestaSegundos, 60)
                assert.equal(primero.cierre, '2020-04-12T18:00:00.000Z')
                assert.equal(Object.hasOwn(primero, 'telefono'), false)
                const individual = await solicitar(ruta, accesoUno)
                assert.equal(individual.status, 200)
                assert.equal(individual.data.total, 15)
                assert.equal(individual.data.usuarios.length, 1)
                assert.ok(individual.data.filas.every((fila) => fila.reclutador === uno.nombre))
                assert.equal(
                    (await solicitar(`${ruta}&usuarioId=${dos.id}`, accesoUno)).status,
                    403,
                )
                assert.equal(
                    (await solicitar(`${ruta}&usuarioId=${dos.id}&formato=xlsx`, accesoUno)).status,
                    403,
                )
                const filtrado = await solicitar(
                    `${ruta}&usuarioId=${dos.id}&vacanteId=${vacantes[1].id}`,
                    accesoAdmin,
                )
                assert.equal(filtrado.data.total, 15)
                assert.ok(filtrado.data.filas.every((fila) => fila.vacante === vacantes[1].nombre))
                assert.equal(
                    (await solicitar(`${ruta}&vacanteId=9999999`, accesoAdmin)).status,
                    404,
                )
                assert.equal((await solicitar(`${ruta}&pagina=0`, accesoAdmin)).status, 400)
                assert.equal((await solicitar(`${ruta}&usuarioId=abc`, accesoAdmin)).status, 400)
                const vacio = await solicitar(
                    '/indicadores/reporte-atencion?mes=2020-03',
                    accesoAdmin,
                )
                assert.equal(vacio.data.total, 0)
                const descarga = await fetch(`${base}${ruta}&formato=xlsx&pagina=2`, {
                    headers: { Authorization: `Bearer ${accesoAdmin}` },
                })
                assert.equal(descarga.status, 200)
                assert.match(descarga.headers.get('content-type'), /spreadsheetml/)
                assert.equal(descarga.headers.get('cache-control'), 'no-store')
                const { default: ExcelJS } = await import('exceljs')
                const libro = new ExcelJS.Workbook()
                await libro.xlsx.load(Buffer.from(await descarga.arrayBuffer()))
                const hoja = libro.worksheets[0]
                assert.equal(hoja.rowCount, 31)
                assert.equal(hoja.getCell('A2').value, '=1+1')
                assert.equal(hoja.getCell('D2').value, 1)
                assert.equal(typeof hoja.getCell('A2').value, 'string')
                // Ver indicadores globales no concede acceso al caso asignado a otro.
                await chats[0].update({ usuario_id: dos.id })
                const restringido = await solicitar(ruta, accesoUno)
                assert.equal(restringido.data.total, 14)
                assert.equal(
                    (await solicitar(`${ruta}&usuarioId=${uno.id}`, accesoAdmin)).data.total,
                    15,
                )
                assert.equal(
                    (await solicitar(`/conversaciones/${chats[0].id}`, accesoUno)).status,
                    404,
                )
                assert.equal(
                    await modelos.LecturaConversacion.count({
                        where: { conversacion_id: chats[0].id },
                    }),
                    0,
                )
            },
        )
        await contexto.test(
            'flujo editable: permisos, borrador, concurrencia, publicacion y simulador aislado',
            async () => {
                const admin = (await login('admin@example.test')).data.token
                const reclutador = (await login()).data.token
                const programador = (await login('programador@example.test')).data.token
                const inicial = await solicitar('/flujo-bot', admin)
                assert.equal(inicial.status, 200)
                assert.equal(inicial.data.configuracion.nodos.length, 28)
                assert.equal(await modelos.ConfiguracionFlujo.count(), 0)
                for (const [ruta, metodo, cuerpo] of [
                    ['/flujo-bot', 'GET'],
                    [
                        '/flujo-bot',
                        'PUT',
                        { revision: 0, configuracion: inicial.data.configuracion },
                    ],
                    ['/flujo-bot/publicar', 'POST', { revision: 1 }],
                    ['/flujo-bot/simular', 'POST', { configuracion: inicial.data.configuracion }],
                ]) {
                    assert.equal((await solicitar(ruta, null, metodo, cuerpo)).status, 401)
                    for (const acceso of [reclutador, programador]) {
                        assert.equal((await solicitar(ruta, acceso, metodo, cuerpo)).status, 403)
                    }
                }
                const flujo = inicial.data.configuracion
                flujo.grupos = [...new Set(flujo.nodos.map((nodo) => nodo.grupo))].map(
                    (nombre, columna) => ({ nombre, columna }),
                )
                flujo.grupos.push({ nombre: 'Seguimiento', columna: flujo.grupos.length })
                flujo.nodos = flujo.nodos.map((nodo, indice) => ({
                    ...nodo,
                    posicion: { columna: indice % 4, fila: Math.floor(indice / 4) },
                }))
                flujo.nodos.find((nodo) => nodo.codigo === 'M00').texto =
                    'Bienvenido a la prueba del editor'
                const guardado = await solicitar('/flujo-bot', admin, 'PUT', {
                    revision: 0,
                    configuracion: flujo,
                })
                assert.equal(guardado.status, 200)
                assert.equal(guardado.data.revision, 1)
                assert.deepEqual(guardado.data.configuracion.nodos, flujo.nodos)
                const recargado = await solicitar('/flujo-bot', admin)
                assert.deepEqual(recargado.data.configuracion.nodos, flujo.nodos)
                assert.deepEqual(recargado.data.configuracion.grupos, flujo.grupos)
                assert.equal((await modelos.ConfiguracionFlujo.findByPk(1)).publicado, null)
                assert.equal(
                    (
                        await solicitar('/flujo-bot', admin, 'PUT', {
                            revision: 0,
                            configuracion: flujo,
                        })
                    ).status,
                    409,
                )
                const cantidades = await Promise.all([
                    modelos.Mensaje.count(),
                    modelos.SesionReclutamiento.count(),
                    modelos.Contacto.count(),
                ])
                const enviosPrevios = envios
                const simulado = await solicitar('/flujo-bot/simular', admin, 'POST', {
                    configuracion: flujo,
                    mensaje: 'MEN?',
                })
                assert.equal(simulado.status, 200)
                assert.match(simulado.data.texto, /prueba del editor/)
                const paso = await solicitar('/flujo-bot/simular', admin, 'POST', {
                    configuracion: flujo,
                    mensaje: '1.',
                    sesion: simulado.data.sesion,
                })
                assert.equal(paso.data.sesion.paso, 'V00')
                assert.deepEqual(
                    await Promise.all([
                        modelos.Mensaje.count(),
                        modelos.SesionReclutamiento.count(),
                        modelos.Contacto.count(),
                    ]),
                    cantidades,
                )
                assert.equal(envios, enviosPrevios)
                const publicado = await solicitar('/flujo-bot/publicar', admin, 'POST', {
                    revision: 1,
                })
                assert.equal(publicado.status, 200)
                assert.equal(publicado.data.version, 1)
                assert.equal(publicado.data.revision, 2)
                assert.equal(publicado.data.pendientePublicar, false)
                assert.deepEqual(
                    (await modelos.ConfiguracionFlujo.findByPk(1)).publicado.grupos,
                    flujo.grupos,
                )
                assert.deepEqual(
                    (await modelos.ConfiguracionFlujo.findByPk(1)).publicado.nodos,
                    flujo.nodos,
                )
                assert.equal(
                    (await solicitar('/flujo-bot/publicar', admin, 'POST', { revision: 2 })).status,
                    400,
                )
                const concurrencia = await Promise.all(
                    [1, 2].map(() =>
                        solicitar('/flujo-bot', admin, 'PUT', {
                            revision: 2,
                            configuracion: flujo,
                        }),
                    ),
                )
                assert.deepEqual(concurrencia.map((fila) => fila.status).sort(), [200, 409])
                const roto = structuredClone(flujo)
                roto.nodos.find((nodo) => nodo.codigo === 'M00').opciones[0].destino = 'X99'
                assert.equal(
                    (
                        await solicitar('/flujo-bot', admin, 'PUT', {
                            revision: 3,
                            configuracion: roto,
                        })
                    ).status,
                    200,
                )
                assert.equal(
                    (await solicitar('/flujo-bot/publicar', admin, 'POST', { revision: 4 })).status,
                    400,
                )
                assert.equal((await modelos.ConfiguracionFlujo.findByPk(1)).version, 1)
                const invalido = structuredClone(flujo)
                invalido.nodos.find((nodo) => nodo.codigo === 'I01').estado = 'activo'
                assert.equal(
                    (
                        await solicitar('/flujo-bot', admin, 'PUT', {
                            revision: 4,
                            configuracion: invalido,
                        })
                    ).status,
                    400,
                )
                assert.equal(
                    (
                        await solicitar('/flujo-bot', admin, 'PUT', {
                            revision: 4,
                            configuracion: { nodos: [null] },
                        })
                    ).status,
                    400,
                )
            },
        )

        await contexto.test(
            'desactivar, publicar y reactivar un paso conserva rutas y recupera sesiones del simulador',
            async () => {
                const admin = (await login('admin@example.test')).data.token
                const actual = await solicitar('/flujo-bot', admin)
                const flujo = structuredClone(actual.data.base)
                const nodo = flujo.nodos.find((fila) => fila.codigo === 'P01')
                const conexiones = structuredClone(nodo.opciones)
                nodo.habilitado = false
                const guardado = await solicitar('/flujo-bot', admin, 'PUT', {
                    revision: actual.data.revision,
                    configuracion: flujo,
                })
                assert.equal(guardado.status, 200)
                const publicado = await solicitar('/flujo-bot/publicar', admin, 'POST', {
                    revision: guardado.data.revision,
                })
                assert.equal(publicado.status, 200)
                assert.equal(
                    publicado.data.configuracion.nodos.find((fila) => fila.codigo === 'P01')
                        .habilitado,
                    false,
                )
                const modelo = await modelos.ConfiguracionFlujo.findByPk(1)
                assert.equal(
                    modelo.publicado.nodos.find((fila) => fila.codigo === 'P01').habilitado,
                    false,
                )
                const pruebas = await Promise.all([
                    modelos.Mensaje.count(),
                    modelos.SesionReclutamiento.count(),
                    modelos.Contacto.count(),
                ])
                const sesion = {
                    paso: 'P01',
                    datos: {
                        flujoMaestro: {
                            area: 'produccion',
                            turno: 'P01',
                            anteriores: ['M00', 'V00', 'P00'],
                        },
                    },
                }
                const simulado = await solicitar('/flujo-bot/simular', admin, 'POST', {
                    configuracion: publicado.data.configuracion,
                    mensaje: '1',
                    sesion,
                })
                assert.equal(simulado.status, 200)
                assert.equal(simulado.data.sesion.paso, 'P00')
                assert.match(simulado.data.texto, /ya no está disponible/)
                assert.doesNotMatch(simulado.data.texto, /1\. Matutino/)
                assert.match(simulado.data.texto, /2\. Vespertino/)
                assert.deepEqual(
                    await Promise.all([
                        modelos.Mensaje.count(),
                        modelos.SesionReclutamiento.count(),
                        modelos.Contacto.count(),
                    ]),
                    pruebas,
                )
                const reactivado = structuredClone(publicado.data.configuracion)
                reactivado.nodos.find((fila) => fila.codigo === 'P01').habilitado = true
                const guardadoActivo = await solicitar('/flujo-bot', admin, 'PUT', {
                    revision: publicado.data.revision,
                    configuracion: reactivado,
                })
                assert.equal(guardadoActivo.status, 200)
                const publicadoActivo = await solicitar('/flujo-bot/publicar', admin, 'POST', {
                    revision: guardadoActivo.data.revision,
                })
                assert.equal(publicadoActivo.status, 200)
                assert.deepEqual(
                    publicadoActivo.data.configuracion.nodos.find((fila) => fila.codigo === 'P01')
                        .opciones,
                    conexiones,
                )
                const activo = await solicitar('/flujo-bot/simular', admin, 'POST', {
                    configuracion: publicadoActivo.data.configuracion,
                    mensaje: '1',
                    sesion: simulado.data.sesion,
                })
                assert.equal(activo.status, 200)
                assert.equal(activo.data.sesion.paso, 'P01')
                const areaApagada = structuredClone(reactivado)
                areaApagada.nodos.find((fila) => fila.codigo === 'P00').habilitado = false
                const guardadoArea = await solicitar('/flujo-bot', admin, 'PUT', {
                    revision: publicadoActivo.data.revision,
                    configuracion: areaApagada,
                })
                assert.equal(guardadoArea.status, 200)
                assert.equal(
                    (
                        await solicitar('/flujo-bot/publicar', admin, 'POST', {
                            revision: guardadoArea.data.revision,
                        })
                    ).status,
                    200,
                )
                assert.equal(
                    (await modelos.Vacante.findOne({ where: { clave: 'produccion' } })).activa,
                    false,
                )
            },
        )
    },
)
