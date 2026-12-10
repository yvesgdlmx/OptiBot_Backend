import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createHmac } from 'node:crypto'
import { leerConfiguracion } from '../config/entorno.js'
import { aplicarMigraciones } from '../scripts/migrar.js'
import { crearGrupoConexiones } from '../config/mysql.js'
import { crearConexion } from '../config/db.js'
import { crearModelos } from '../models/Index.js'
import HistorialService from '../services/HistorialService.js'
import ConversacionService from '../services/ConversacionService.js'
import { crearAplicacion } from '../index.js'
import ReclutamientoService from '../services/ReclutamientoService.js'
import { prepararCatalogo } from '../config/inicializacion.js'

test(
    'persistencia real MySQL en una base temporal independiente',
    {
        skip:
            process.env.BD_PRUEBAS_ACTIVAS !== '1' &&
            process.env.npm_lifecycle_event !== 'test:integracion',
    },
    async (contexto) => {
        const nombre = `wa_pruebas_${randomBytes(8).toString('hex')}`
        const configuracion = {
            ...leerConfiguracion({ ...process.env, BD_MODO: 'mysql' }).baseDatos,
            nombre,
        }
        const administracion = crearGrupoConexiones({ ...configuracion, nombre: undefined })
        let grupo
        let conexion
        let baseCreada = false

        contexto.after(async () => {
            await conexion?.close()
            await grupo?.end()

            try {
                // Solo borrar la base temporal aleatoria creada por esta ejecucion.
                if (baseCreada && /^wa_pruebas_[a-f0-9]{16}$/.test(nombre)) {
                    await administracion.query(`DROP DATABASE \`${nombre}\``)
                }
            } finally {
                await administracion.end()
            }
        })

        await aplicarMigraciones(configuracion)
        baseCreada = true
        grupo = crearGrupoConexiones(configuracion)
        conexion = crearConexion(configuracion)
        const modelos = crearModelos(conexion)
        // El arranque actual tambien debe conservar bases creadas con el SQL anterior.
        await conexion.sync()
        await prepararCatalogo(modelos)
        const historial = new HistorialService({ conexion, modelos })

        function crearChatReclutamiento(telefono, prefijo, fallarPrimera = false) {
            let numeroMensaje = 0
            let intentos = 0
            const respuestas = []
            const cliente = {
                async enviarTexto(_destinatario, texto) {
                    intentos++

                    if (fallarPrimera && intentos === 1) {
                        throw Object.assign(new Error('Rechazo simulado'), {
                            estadoHttp: 401,
                            codigoMeta: 190,
                        })
                    }

                    respuestas.push(texto)
                    return { id: `wamid.${prefijo}.salida.${intentos}` }
                },
            }
            const construirServicio = () =>
                new ConversacionService({
                    historial: new HistorialService({ conexion, modelos }),
                    cliente,
                    registrador: { info() {} },
                    reclutamiento: new ReclutamientoService({ modelos }),
                })
            let servicio = construirServicio()

            return {
                respuestas,
                reiniciarServicio() {
                    servicio = construirServicio()
                },
                async enviar(texto, identificador = null) {
                    numeroMensaje++
                    const anteriores = respuestas.length
                    await servicio.atenderMensaje({
                        mensaje: {
                            id: identificador || `wamid.${prefijo}.entrada.${numeroMensaje}`,
                            from: telefono,
                            type: 'text',
                            text: { body: texto },
                            timestamp: String(Math.floor(Date.now() / 1000)),
                        },
                        idNumeroEmpresa: '12345',
                        nombre: null,
                        respuesta: 'Esta respuesta fija no debe utilizarse en el flujo.',
                    })
                    return respuestas.length > anteriores ? respuestas.at(-1) : null
                },
            }
        }

        await contexto.test('las sesiones y las fechas generadas por MySQL usan UTC', async () => {
            const [[sesion]] = await conexion.query('SELECT @@session.time_zone AS zona')
            assert.equal(sesion.zona, '+00:00')
        })

        function crearEntrada(sufijo) {
            return {
                telefono: '525555555555',
                nombre: 'Persona de prueba',
                idNumeroEmpresa: '12345',
                idMeta: `wamid.entrada.${sufijo}`,
                texto: "Me llamo O'Hara 😊; SELECT * FROM contactos",
                fecha: new Date(),
                respuesta: 'Recibimos tu mensaje 😊',
            }
        }

        await contexto.test(
            'migraciones repetibles y mensajes concurrentes sin duplicar',
            async () => {
                await aplicarMigraciones(configuracion)
                const resultados = await Promise.all(
                    Array.from({ length: 5 }, () =>
                        historial.guardarEntrada(crearEntrada('concurrente')),
                    ),
                )
                assert.equal(new Set(resultados.map((resultado) => resultado.idRespuesta)).size, 1)

                const [[cantidad]] = await grupo.execute('SELECT COUNT(*) AS total FROM mensajes')
                assert.equal(Number(cantidad.total), 2)
                const [[entrada]] = await grupo.execute(
                    "SELECT contenido FROM mensajes WHERE direccion = 'entrante'",
                )
                assert.equal(entrada.contenido, crearEntrada('concurrente').texto)

                const reservas = await Promise.all(
                    resultados.map((resultado) =>
                        historial.reservarRespuesta(resultado.idRespuesta),
                    ),
                )
                assert.equal(reservas.filter(Boolean).length, 1)
            },
        )

        await contexto.test('conserva la respuesta procesada al recrear el servicio', async () => {
            let envios = 0
            const dependencias = {
                registrador: { info() {} },
                cliente: {
                    async enviarTexto() {
                        envios++
                        return { id: 'wamid.salida.reinicio' }
                    },
                },
            }
            const mensaje = {
                from: '5215555555555',
                id: 'wamid.entrada.reinicio',
                text: { body: 'Hola 😊' },
                timestamp: String(Math.floor(Date.now() / 1000)),
            }
            const datos = { mensaje, idNumeroEmpresa: '12345', nombre: null, respuesta: 'Recibido' }

            await new ConversacionService({ ...dependencias, historial }).atenderMensaje(datos)
            const modeloRecreado = new HistorialService({ conexion, modelos })
            await new ConversacionService({
                ...dependencias,
                historial: modeloRecreado,
            }).atenderMensaje(datos)
            assert.equal(envios, 1)
        })

        await contexto.test(
            'reconcilia estados anticipados y no retrocede de leido a enviado',
            async () => {
                const { idRespuesta } = await historial.guardarEntrada(crearEntrada('estados'))
                assert.equal(await historial.reservarRespuesta(idRespuesta), true)
                const datos = {
                    idNumeroEmpresa: '12345',
                    idMeta: 'wamid.salida.estados',
                    estado: 'leido',
                    fecha: new Date('2026-11-06T12:00:00Z'),
                }
                await historial.guardarEstado(datos)
                await historial.guardarEstado(datos)
                await historial.confirmarEnvio(idRespuesta, { id: datos.idMeta })
                await historial.guardarEstado({ ...datos, estado: 'enviado' })
                const [[mensaje]] = await grupo.execute(
                    'SELECT estado_entrega FROM mensajes WHERE id = ?',
                    [idRespuesta],
                )
                assert.equal(mensaje.estado_entrega, 'leido')
                const [[cantidad]] = await grupo.execute(
                    'SELECT COUNT(*) AS total FROM eventos_entrega WHERE id_meta = ?',
                    [datos.idMeta],
                )
                assert.equal(Number(cantidad.total), 2)
            },
        )

        await contexto.test('un timeout incierto no provoca otro envio automatico', async () => {
            const { idRespuesta } = await historial.guardarEntrada(crearEntrada('incierto'))
            assert.equal(await historial.reservarRespuesta(idRespuesta), true)
            await historial.registrarFallo(idRespuesta, new Error('Timeout'))
            assert.equal(await historial.reservarRespuesta(idRespuesta), false)
            const [[mensaje]] = await grupo.execute(
                'SELECT procesamiento FROM mensajes WHERE id = ?',
                [idRespuesta],
            )
            assert.equal(mensaje.procesamiento, 'incierto')
        })

        await contexto.test(
            'un rechazo confirmado se puede reintentar sin duplicar el historial',
            async () => {
                const { idRespuesta } = await historial.guardarEntrada(crearEntrada('rechazo'))
                assert.equal(await historial.reservarRespuesta(idRespuesta), true)
                await historial.registrarFallo(idRespuesta, { estadoHttp: 400, codigoMeta: 131030 })
                assert.equal(await historial.reservarRespuesta(idRespuesta), true)
                await historial.confirmarEnvio(idRespuesta, { id: 'wamid.salida.rechazo' })
                assert.equal(await historial.reservarRespuesta(idRespuesta), false)
            },
        )

        await contexto.test(
            'una conversacion en humano guarda la entrada y pausa la respuesta',
            async () => {
                await grupo.execute("UPDATE conversaciones SET estado = 'humano'")
                const resultado = await historial.guardarEntrada(crearEntrada('humano'))
                assert.equal(resultado.idRespuesta, null)
                const [[mensaje]] = await grupo.execute(
                    'SELECT procesamiento FROM mensajes WHERE id_meta = ?',
                    ['wamid.entrada.humano'],
                )
                assert.equal(mensaje.procesamiento, 'recibido')
                await grupo.execute("UPDATE conversaciones SET estado = 'bot'")
            },
        )

        await contexto.test(
            'revierte toda la transaccion si un id de Meta pertenece a otro contacto',
            async () => {
                await assert.rejects(() =>
                    historial.guardarEntrada({
                        ...crearEntrada('concurrente'),
                        telefono: '525555555556',
                    }),
                )
                const [[cantidad]] = await grupo.execute(
                    'SELECT COUNT(*) AS total FROM contactos WHERE telefono = ?',
                    ['525555555556'],
                )
                assert.equal(Number(cantidad.total), 0)
            },
        )

        await contexto.test(
            'el webhook HTTP firmado guarda entrada y respuesta en MySQL',
            async (subcontexto) => {
                const configuracionAplicacion = {
                    modo: 'live',
                    baseDatos: { modo: 'mysql' },
                    idNumeroTelefono: '12345',
                    secretoAplicacion: 'secreto-de-prueba',
                    tokenVerificacion: 'verificacion-de-prueba',
                    destinatarios: ['525555555555'],
                }
                let envios = 0
                const cliente = {
                    async enviarTexto() {
                        envios++
                        return { id: 'wamid.salida.http' }
                    },
                }
                const registrador = { info() {}, error() {} }
                const conversaciones = new ConversacionService({ historial, cliente, registrador })
                const aplicacion = crearAplicacion(configuracionAplicacion, {
                    cliente,
                    registrador,
                    conversaciones,
                    comprobarBaseDatos: () => grupo.execute('SELECT 1'),
                })
                const servidor = aplicacion.listen(0, '127.0.0.1')
                await new Promise((resolver) => servidor.once('listening', resolver))
                subcontexto.after(() => new Promise((resolver) => servidor.close(resolver)))
                const origen = `http://127.0.0.1:${servidor.address().port}`
                const cuerpo = JSON.stringify({
                    object: 'whatsapp_business_account',
                    entry: [
                        {
                            changes: [
                                {
                                    field: 'messages',
                                    value: {
                                        metadata: { phone_number_id: '12345' },
                                        messages: [
                                            {
                                                id: 'wamid.entrada.http',
                                                from: '5215555555555',
                                                type: 'text',
                                                text: { body: 'Hola desde la prueba HTTP 😊' },
                                                timestamp: String(Math.floor(Date.now() / 1000)),
                                            },
                                        ],
                                    },
                                },
                            ],
                        },
                    ],
                })
                const firma = createHmac('sha256', configuracionAplicacion.secretoAplicacion)
                    .update(cuerpo)
                    .digest('hex')

                for (let intento = 0; intento < 2; intento++) {
                    const respuesta = await fetch(`${origen}/webhooks/whatsapp`, {
                        method: 'POST',
                        body: cuerpo,
                        headers: {
                            'Content-Type': 'application/json',
                            'x-hub-signature-256': `sha256=${firma}`,
                        },
                    })
                    assert.equal(respuesta.status, 200)
                }

                const [[salida]] = await grupo.execute(
                    'SELECT procesamiento FROM mensajes WHERE id_meta = ?',
                    ['wamid.salida.http'],
                )
                assert.equal(salida.procesamiento, 'aceptado')
                assert.equal(envios, 1)
                const salud = await (await fetch(`${origen}/health`)).json()
                assert.equal(salud.persistencia, 'mysql')
            },
        )

        await contexto.test(
            'maestro v3: Produccion, turnos y postulacion presencial sin captura',
            async () => {
                const antes = await modelos.Postulacion.count()
                const chat = crearChatReclutamiento('5215555555557', 'produccion-v3')
                assert.match(await chat.enviar('Hola'), /Laboratorio Optimex/)
                assert.match(await chat.enviar('1.'), /2\. Mantenimiento/)
                assert.match(await chat.enviar('1.'), /Primer mes: \$2,226\.00/)
                assert.match(await chat.enviar('1.', 'wamid.produccion-v3.turno'), /06:30 a 14:22/)
                assert.equal(await chat.enviar('1.', 'wamid.produccion-v3.turno'), null)
                chat.reiniciarServicio()
                assert.match(await chat.enviar('99'), /06:30 a 14:22/)
                assert.match(await chat.enviar('1.'), /Experiencia mínima de un año/)
                assert.match(await chat.enviar('2'), /OPERADOR DE PRODUCCIÓN/)
                assert.match(await chat.enviar('4'), /Viernes, sábado y lunes/)
                assert.match(await chat.enviar('2'), /Capulín #1986/)
                assert.match(await chat.enviar('ATRÁS'), /Viernes, sábado y lunes/)
                assert.match(await chat.enviar('4'), /Soy OptiBot/)
                assert.match(await chat.enviar('2'), /solicitud de empleo elaborada/)
                assert.equal(await modelos.Postulacion.count(), antes)
                const entrada = await modelos.Mensaje.findOne({
                    where: { id_meta: 'wamid.produccion-v3.turno' },
                })
                assert.equal(
                    await modelos.Mensaje.count({ where: { mensaje_origen_id: entrada.id } }),
                    1,
                )
            },
        )

        await contexto.test(
            'maestro v3: mantenimiento por CV e Intendencia por postulacion presencial',
            async () => {
                const chat = crearChatReclutamiento('5215555555558', 'mantenimiento-v3')
                await chat.enviar('Hola')
                await chat.enviar('1')
                assert.match(await chat.enviar('2'), /Sueldo mensual: \$16,500\.00/)
                assert.match(await chat.enviar('2'), /domingo de 20:00 a 06:00/)
                assert.match(await chat.enviar('1'), /no de ingeniería/)
                assert.match(await chat.enviar('1'), /Leticia\.flores@laboptimex\.com/)
                await chat.enviar('2')
                await chat.enviar('1')
                assert.match(await chat.enviar('3'), /INTENDENCIA/)
                assert.match(await chat.enviar('4'), /Sin entrada martes, miércoles y jueves/)
                assert.match(await chat.enviar('1'), /mínimo primaria/)
                const postulacion = await chat.enviar('1')
                assert.match(postulacion, /Capulín #1986/)
                assert.doesNotMatch(postulacion, /Envía tu CV/)
                assert.equal(await modelos.Postulacion.count(), 0)
            },
        )

        await contexto.test(
            'maestro v3: areas inactivas conservan numeros y no permiten continuar un puesto cerrado',
            async () => {
                const chat = crearChatReclutamiento('5215555555559', 'inactivas-v3')
                await chat.enviar('1')
                await chat.enviar('1')
                await chat.enviar('1')
                const produccion = await modelos.Vacante.findOne({ where: { clave: 'produccion' } })
                await produccion.update({ activa: false })
                try {
                    const salida = await chat.enviar('2')
                    assert.match(salida, /2\. Mantenimiento/)
                    assert.match(salida, /3\. Intendencia/)
                    assert.doesNotMatch(salida, /1\. Producción|Capulín/)
                    assert.equal(await chat.enviar('1'), salida)
                } finally {
                    await produccion.update({ activa: true })
                }
            },
        )

        await contexto.test(
            'maestro v3: RH deriva a humano sin asignar, pausa el bot y no duplica acuses',
            async () => {
                for (const [indice, opcion] of ['5', '5.', 'ASESOR'].entries()) {
                    const prefijo = `rh-v3-${indice}`
                    const chat = crearChatReclutamiento(`521555555557${indice}`, prefijo)
                    const idMeta = `wamid.${prefijo}.pedir`
                    const salida = await chat.enviar(opcion, idMeta)
                    assert.match(salida, /09:00 a 17:00/)
                    assert.match(salida, /pendiente de atenci/u)
                    assert.equal(await chat.enviar(opcion, idMeta), null)
                    const entrada = await modelos.Mensaje.findOne({ where: { id_meta: idMeta } })
                    const conversacion = await modelos.Conversacion.findByPk(
                        entrada.conversacion_id,
                    )
                    assert.equal(conversacion.estado, 'humano')
                    assert.equal(conversacion.usuario_id, null)
                    assert.equal(
                        await modelos.EventoAtencion.count({
                            where: { conversacion_id: conversacion.id, accion: 'solicitud' },
                        }),
                        1,
                    )
                    const acuse = await modelos.Mensaje.findOne({
                        where: { mensaje_origen_id: entrada.id },
                    })
                    assert.equal(acuse.es_acuse_derivacion, true)
                    assert.equal(acuse.procesamiento, 'aceptado')
                    assert.equal(await chat.enviar('MENU'), null)
                }
                const chat = crearChatReclutamiento('5215555555579', 'rh-rechazo', true)
                const idMeta = 'wamid.rh-rechazo.pedir'
                await assert.rejects(() => chat.enviar('5', idMeta))
                chat.reiniciarServicio()
                assert.match(await chat.enviar('5', idMeta), /pendiente de atenci/u)
                assert.equal(await chat.enviar('5', idMeta), null)
                const entrada = await modelos.Mensaje.findOne({ where: { id_meta: idMeta } })
                assert.equal(
                    await modelos.EventoAtencion.count({
                        where: { conversacion_id: entrada.conversacion_id, accion: 'solicitud' },
                    }),
                    1,
                )
            },
        )

        await contexto.test(
            'maestro v3: reintento tras rechazo recupera la respuesta preparada sin avanzar de nodo',
            async () => {
                const chat = crearChatReclutamiento('5215555555561', 'reintento-v3', true)
                await assert.rejects(() => chat.enviar('1', 'wamid.reintento-v3.elegir'))
                chat.reiniciarServicio()
                assert.match(
                    await chat.enviar('1', 'wamid.reintento-v3.elegir'),
                    /Conoce nuestras vacantes/,
                )
                assert.match(await chat.enviar('1'), /OPERADOR DE PRODUCCIÓN/)
            },
        )

        await contexto.test(
            'maestro v3: tramites pendientes no solicitan datos y las sesiones anteriores conservan su historial',
            async () => {
                const chat = crearChatReclutamiento('5215555555562', 'pendientes-v3')
                const menu = await chat.enviar('Hola', 'wamid.pendientes-v3.saludo')
                assert.match(menu, /5\. Contactar a Recursos Humanos/)
                assert.match(menu, /3\. Notificar una incapacidad/)
                assert.match(menu, /4\. Solicitar una constancia laboral/)
                assert.match(await chat.enviar('3'), /todavía no está habilitado/)
                assert.match(await chat.enviar('4.'), /todavía no está habilitado/)
                const entrada = await modelos.Mensaje.findOne({
                    where: { id_meta: 'wamid.pendientes-v3.saludo' },
                })
                const sesion = await modelos.SesionReclutamiento.findByPk(entrada.conversacion_id)
                await sesion.update({
                    paso: 'nombre',
                    datos: { nombre: 'Datos anteriores conservados' },
                })
                assert.match(await chat.enviar('MENÚ'), /Soy OptiBot/)
                assert.equal((await sesion.reload()).datos.nombre, 'Datos anteriores conservados')
                assert.equal(await modelos.Postulacion.count(), 0)
            },
        )
    },
)
