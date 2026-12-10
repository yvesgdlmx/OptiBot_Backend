import { crearHash, verificarPassword } from './password.js'

export const USUARIOS_DEMO = [
    { nombre: 'Ana Torres', email: 'reclutador.demo1@optimex.local' },
    { nombre: 'Carlos Ruiz', email: 'reclutador.demo2@optimex.local' },
    { nombre: 'Laura Perez', email: 'reclutador.demo3@optimex.local' },
    { nombre: 'Diego Ramos', email: 'reclutador.demo4@optimex.local' },
    { nombre: 'Sofia Lopez', email: 'reclutador.demo5@optimex.local' },
]

const NOMBRES_INICIALES = [
    'María Fernanda García',
    'José Luis Hernández',
    'Ana Paola Martínez',
    'Carlos Eduardo López',
    'Daniela Rodríguez',
    'Miguel Ángel Pérez',
    'Valeria Sánchez',
    'Luis Fernando Ramírez',
    'Gabriela Torres',
    'Jorge Alberto Flores',
    'Alejandra Cruz',
    'Ricardo Mendoza',
    'Sofía Morales',
    'Juan Carlos Ortiz',
    'Andrea Jiménez',
    'David Navarro',
    'Paola Castillo',
    'Francisco Reyes',
    'Monserrat Vargas',
    'Arturo Romero',
    'Claudia Aguilar',
    'Eduardo Gutiérrez',
    'Diana Patricia Ruiz',
    'Sergio Vázquez',
    'Verónica Medina',
    'Manuel Salazar',
    'Karla Domínguez',
    'Óscar Rojas',
    'Brenda Contreras',
    'Roberto Valdez',
    'Adriana Campos',
    'Fernando Espinoza',
    'Natalia Guerrero',
    'Alberto Serrano',
    'Patricia Luna',
    'Héctor Sandoval',
    'Lucía Cabrera',
    'Raúl Cervantes',
    'Isabel Acosta',
    'Enrique Ponce',
]

const NOMBRES_ADICIONALES = [
    'Alejandro',
    'Mariana',
    'Sebastián',
    'Ximena',
    'Mauricio',
    'Camila',
    'Emiliano',
    'Renata',
    'Rodrigo',
    'Regina',
    'Leonardo',
    'Paulina',
    'Ángel',
    'Fátima',
    'Cristian',
    'Vanessa',
    'Iván',
    'Beatriz',
    'Felipe',
    'Teresa',
]
const APELLIDOS = [
    'García',
    'Hernández',
    'Martínez',
    'López',
    'Rodríguez',
    'Pérez',
    'Sánchez',
    'Ramírez',
    'Torres',
    'Flores',
    'Cruz',
    'Mendoza',
    'Morales',
    'Ortiz',
    'Jiménez',
    'Navarro',
    'Castillo',
    'Reyes',
    'Vargas',
    'Romero',
]

export const NOMBRES_CANDIDATOS = [
    ...NOMBRES_INICIALES,
    ...Array.from({ length: 160 }, (_, indice) => {
        const nombre = NOMBRES_ADICIONALES[indice % NOMBRES_ADICIONALES.length]
        const paterno = APELLIDOS[Math.floor(indice / NOMBRES_ADICIONALES.length)]
        const materno = APELLIDOS[(indice * 3 + 7) % APELLIDOS.length]
        return `${nombre} ${paterno} ${materno}`
    }),
]

const obtenerFicha = (nombre, vacante) => ({
    nombre,
    ciudad: 'Guadalajara',
    experiencia:
        vacante.clave === 'produccion'
            ? 'Dos años de experiencia en empaque y revisión de producto.'
            : 'Experiencia en limpieza de oficinas y áreas de trabajo.',
    disponibilidad: 'Disponibilidad de horario e incorporación inmediata',
    vacanteNombre: vacante.nombre,
})

async function actualizarPresentacion(
    modelos,
    conversacion,
    indice,
    nombreAnterior,
    ficha,
    opciones,
) {
    const sesion = await modelos.SesionReclutamiento.findByPk(conversacion.id, opciones)
    if (sesion) {
        const datos = { ...sesion.datos }
        const anteriores = {
            nombre: nombreAnterior,
            ciudad: 'Guadalajara (demostracion)',
            experiencia: 'Experiencia ficticia para probar la ficha del candidato.',
            disponibilidad: 'Turno de ejemplo',
        }
        for (const [clave, valor] of Object.entries(anteriores)) {
            if (datos[clave] === valor) {
                datos[clave] = ficha[clave]
            }
        }
        await sesion.update({ datos }, { ...opciones, silent: true })
    }
    if (
        conversacion.nota ===
        'DEMOSTRACION: datos ficticios para probar el panel y los indicadores. No se envio nada a WhatsApp.'
    ) {
        await conversacion.update({ nota: '' }, { ...opciones, silent: true })
    }
    const prefijo = `demo.v1.${conversacion.numero_empresa_id}.${indice}.`
    const mensajes = await modelos.Mensaje.findAll({
        where: { conversacion_id: conversacion.id },
        ...opciones,
    })
    for (const mensaje of mensajes) {
        if (mensaje.id_meta?.startsWith(prefijo) && mensaje.contenido.startsWith('[DEMO] ')) {
            await mensaje.update(
                { contenido: mensaje.contenido.slice(7) },
                { ...opciones, silent: true },
            )
        }
    }
}

export function validarEntornoDemo(configuracion, entorno = process.env.NODE_ENV) {
    if (
        entorno === 'production' ||
        configuracion.baseDatos.modo !== 'mysql' ||
        !['localhost', '127.0.0.1', '::1'].includes(configuracion.baseDatos.host)
    ) {
        throw new Error('Los datos demo solo se cargan en MySQL local de desarrollo')
    }
    if (!configuracion.idNumeroTelefono) {
        throw new Error('Configura WHATSAPP_PHONE_NUMBER_ID para ver los datos en el panel')
    }
}

export async function crearDatosDemo({
    conexion,
    modelos,
    configuracion,
    passwords,
    ahora = new Date(),
    cantidad = 200,
}) {
    validarEntornoDemo(configuracion)
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > NOMBRES_CANDIDATOS.length) {
        throw new Error('La cantidad de candidatos debe estar entre 1 y 200')
    }
    if (
        !Array.isArray(passwords) ||
        passwords.length !== 5 ||
        passwords.some((password) => typeof password !== 'string' || password.length < 12)
    ) {
        throw new Error('Faltan las credenciales de las cinco cuentas demo')
    }
    const hashes = []
    for (const password of passwords) {
        hashes.push(await crearHash(password))
    }
    return conexion.transaction(async (transaccion) => {
        const opciones = { transaction: transaccion }
        const usuarios = []
        let usuariosCreados = 0
        let conversacionesCreadas = 0
        for (const [indice, datos] of USUARIOS_DEMO.entries()) {
            const [usuario, creado] = await modelos.Usuario.findOrCreate({
                where: { email: datos.email },
                defaults: { ...datos, rol: 'reclutador', password_hash: hashes[indice] },
                ...opciones,
            })
            if (
                !creado &&
                (![datos.nombre, `[Demo] ${datos.nombre}`].includes(usuario.nombre) ||
                    usuario.rol !== 'reclutador' ||
                    !(await verificarPassword(passwords[indice], usuario.password_hash)))
            ) {
                throw new Error('Una cuenta demo existente no coincide. Se conserva sin modificar')
            }
            if (usuario.nombre === `[Demo] ${datos.nombre}`) {
                await usuario.update({ nombre: datos.nombre }, opciones)
            }
            usuarios.push(usuario)
            usuariosCreados += Number(creado)
        }
        const vacantes = await modelos.Vacante.findAll({
            where: { clave: ['produccion', 'limpieza'] },
            order: [['clave', 'ASC']],
            ...opciones,
        })
        if (vacantes.length !== 2) {
            throw new Error('Faltan las vacantes de Produccion y Limpieza')
        }
        for (let indice = 0; indice < cantidad; indice++) {
            const grupo = Math.floor(indice / 8) % usuarios.length
            const caso = indice % 8
            const usuario = usuarios[grupo]
            const vacante = vacantes[indice % 2]
            // Identificadores deliberadamente no telefonicos: nunca corresponden a una persona.
            const telefono = `DEMO-${String(indice + 1).padStart(6, '0')}`
            const nombre = NOMBRES_CANDIDATOS[indice]
            const nombreAnterior = `[Demo] Candidato ${String(indice + 1).padStart(2, '0')}`
            const ficha = obtenerFicha(nombre, vacante)
            const [contacto, nuevo] = await modelos.Contacto.findOrCreate({
                where: { telefono },
                defaults: { nombre },
                ...opciones,
            })
            if (!nuevo && ![nombre, nombreAnterior].includes(contacto.nombre)) {
                throw new Error('Un contacto demo existente no coincide. Se conserva sin modificar')
            }
            if (contacto.nombre === nombreAnterior) {
                await contacto.update({ nombre }, opciones)
            }
            const [conversacion, creada] = await modelos.Conversacion.findOrCreate({
                where: {
                    contacto_id: contacto.id,
                    numero_empresa_id: configuracion.idNumeroTelefono,
                },
                defaults: {
                    ultimo_mensaje_en: ahora,
                    nota: '',
                },
                ...opciones,
            })
            if (!creada) {
                await actualizarPresentacion(
                    modelos,
                    conversacion,
                    indice,
                    nombreAnterior,
                    ficha,
                    opciones,
                )
                continue
            }
            conversacionesCreadas++
            const bot = caso === 6
            const sinAsignar = caso === 7
            const respondida = caso < 6 - Math.floor(grupo / 2)
            const cerrada = caso < 5 - grupo
            const dias = !bot && !sinAsignar && !cerrada && caso === 5 ? 0 : indice % 26
            const inicio = new Date(
                ahora.getTime() - dias * 86400000 - 4 * 3600000 - indice * 60000,
            )
            const segundos = 45 + grupo * 180 + caso * 45
            const fechaSolicitud = new Date(inicio.getTime() + 60000)
            const fechaRespuesta = new Date(fechaSolicitud.getTime() + segundos * 1000)
            let ultimaFecha = fechaSolicitud
            const mensaje = async (numero, texto, direccion, fecha, autor = null) =>
                modelos.Mensaje.create(
                    {
                        conversacion_id: conversacion.id,
                        id_meta: `demo.v1.${configuracion.idNumeroTelefono}.${indice}.${numero}`,
                        direccion,
                        contenido: texto,
                        procesamiento: direccion === 'entrante' ? 'recibido' : 'simulado',
                        usuario_id: autor,
                        fecha_meta: fecha,
                        creado_en: fecha,
                        actualizado_en: fecha,
                    },
                    opciones,
                )
            const evento = async (accion, fecha, autor = null, adicionales = {}) =>
                modelos.EventoAtencion.create(
                    {
                        conversacion_id: conversacion.id,
                        accion,
                        usuario_id: autor,
                        creado_en: fecha,
                        ...adicionales,
                    },
                    opciones,
                )
            await mensaje(
                1,
                `Hola, quiero informacion sobre la vacante de ${vacante.nombre}.`,
                'entrante',
                inicio,
            )
            await mensaje(
                2,
                'Bienvenido al reclutamiento de Optimex SA de CV. Tenemos vacantes de Produccion y Limpieza.',
                'saliente',
                new Date(inicio.getTime() + 2000),
            )
            if (!bot) {
                await mensaje(
                    3,
                    'Quisiera hablar con un reclutador, por favor.',
                    'entrante',
                    fechaSolicitud,
                )
                await evento('solicitud', fechaSolicitud)
                await mensaje(
                    4,
                    'Tu conversacion quedo pendiente de atencion humana.',
                    'saliente',
                    new Date(fechaSolicitud.getTime() + 1000),
                )
                if (!sinAsignar) {
                    await evento('tomar', new Date(fechaSolicitud.getTime() + 20000), usuario.id)
                }
                if (respondida) {
                    const salida = await mensaje(
                        5,
                        `Hola, soy ${usuario.nombre}. Con gusto te explico los requisitos de la vacante.`,
                        'saliente',
                        fechaRespuesta,
                        usuario.id,
                    )
                    // Fixture de KPI: no es una confirmacion real de Meta. Los mensajes siguen como simulados.
                    await evento('respuesta', fechaRespuesta, usuario.id, {
                        mensaje_id: salida.id,
                        primera_respuesta_segundos: segundos,
                    })
                    ultimaFecha = new Date(fechaRespuesta.getTime() + 120000)
                    await mensaje(
                        6,
                        'Muchas gracias por la informacion. Estoy interesado en continuar.',
                        'entrante',
                        ultimaFecha,
                    )
                }
                if (cerrada) {
                    await evento('resolver', new Date(ultimaFecha.getTime() + 60000), usuario.id)
                }
            }
            await modelos.SesionReclutamiento.create(
                {
                    conversacion_id: conversacion.id,
                    vacante_id: vacante.id,
                    paso: bot ? 'vacante' : 'humano',
                    datos: ficha,
                },
                opciones,
            )
            await conversacion.update(
                {
                    estado: bot ? 'bot' : cerrada ? 'cerrada' : 'humano',
                    usuario_id: !bot && !cerrada && !sinAsignar ? usuario.id : null,
                    ultimo_mensaje_en: ultimaFecha,
                    creado_en: inicio,
                },
                opciones,
            )
        }
        return { usuariosCreados, conversacionesCreadas }
    })
}
