import { obtenerDestinatarioAutorizado } from '../helpers/destinatarios.js'

export const TEXTO_CONFIRMACION =
    'Hola, recibimos tu mensaje. Este es el canal de pruebas de reclutamiento de la empresa. Pronto podrás consultar vacantes y hablar con nuestro equipo.'

class WebhookService {
    constructor({ configuracion, cliente, registrador = console, conversaciones = null }) {
        this.configuracion = configuracion
        this.cliente = cliente
        this.registrador = registrador
        this.conversaciones = conversaciones
        this.mensajesProcesados = new Map()
        this.mensajesPendientes = new Map()
        this.vigenciaMilisegundos = 24 * 60 * 60 * 1000
    }

    async procesarMensaje(mensaje) {
        const ahora = Date.now()

        for (const [id, fecha] of this.mensajesProcesados) {
            if (ahora - fecha > this.vigenciaMilisegundos) {
                this.mensajesProcesados.delete(id)
            }
        }

        if (this.mensajesProcesados.has(mensaje.id)) {
            return
        }

        if (this.mensajesPendientes.has(mensaje.id)) {
            return this.mensajesPendientes.get(mensaje.id)
        }

        const tarea = (async () => {
            await this.cliente.enviarTexto(mensaje.from, TEXTO_CONFIRMACION)
            this.mensajesProcesados.set(mensaje.id, Date.now())

            if (this.mensajesProcesados.size > 10000) {
                this.mensajesProcesados.delete(this.mensajesProcesados.keys().next().value)
            }

            this.registrador.info(`Mensaje de texto procesado (${this.configuracion.modo}).`)
        })()

        this.mensajesPendientes.set(mensaje.id, tarea)

        try {
            await tarea
        } finally {
            this.mensajesPendientes.delete(mensaje.id)
        }
    }

    async procesarWebhook(evento) {
        if (evento.object !== 'whatsapp_business_account') {
            return
        }

        // Los nombres de las propiedades recibidas están definidos por la API de Meta.
        for (const entrada of evento.entry || []) {
            for (const cambio of entrada.changes || []) {
                if (cambio.field !== 'messages') {
                    continue
                }

                const datos = cambio.value

                if (
                    this.configuracion.modo === 'live' &&
                    datos?.metadata?.phone_number_id !== this.configuracion.idNumeroTelefono
                ) {
                    this.registrador.info(
                        'Mensaje omitido: numero empresarial distinto al configurado.',
                    )
                    continue
                }

                const idNumeroEmpresa =
                    datos?.metadata?.phone_number_id || this.configuracion.idNumeroTelefono

                if (datos?.messages?.length) {
                    this.registrador.info('Webhook recibido con mensajes entrantes.')
                }

                if (datos?.statuses?.length) {
                    for (const estado of datos.statuses) {
                        const estadosConocidos = ['sent', 'delivered', 'read', 'failed']
                        const nombreEstado = estadosConocidos.includes(estado.status)
                            ? estado.status
                            : 'desconocido'
                        const codigos = (estado.errors || [])
                            .map((error) => error.code)
                            .filter(Number.isInteger)

                        this.registrador.info(
                            `Estado de envio: ${nombreEstado}; codigos: ${codigos.join(', ') || 'ninguno'}.`,
                        )

                        if (this.conversaciones) {
                            await this.conversaciones.registrarEstado({ estado, idNumeroEmpresa })
                        }
                    }
                }

                for (const mensaje of datos?.messages || []) {
                    if (
                        mensaje.type !== 'text' ||
                        !mensaje.text?.body ||
                        typeof mensaje.id !== 'string' ||
                        !/^\d{7,15}$/.test(mensaje.from)
                    ) {
                        this.registrador.info(
                            'Mensaje omitido: formato o tipo de mensaje no admitido.',
                        )
                        continue
                    }

                    if (
                        this.configuracion.modo === 'live' &&
                        !obtenerDestinatarioAutorizado(
                            mensaje.from,
                            this.configuracion.destinatarios,
                        )
                    ) {
                        this.registrador.info(
                            'Mensaje omitido: remitente fuera de la lista de pruebas.',
                        )
                        continue
                    }

                    // Evitar responder a entregas antiguas fuera de la ventana de atención.
                    const fechaMensaje = Number(mensaje.timestamp) * 1000

                    if (
                        !Number.isFinite(fechaMensaje) ||
                        Date.now() - fechaMensaje > this.vigenciaMilisegundos ||
                        fechaMensaje > Date.now() + 60000
                    ) {
                        this.registrador.info(
                            'Mensaje omitido: fecha fuera de la ventana de atencion.',
                        )
                        continue
                    }

                    if (this.conversaciones) {
                        const nombre = datos.contacts?.find(
                            (contacto) => contacto.wa_id === mensaje.from,
                        )?.profile?.name

                        await this.conversaciones.atenderMensaje({
                            mensaje,
                            idNumeroEmpresa,
                            nombre: typeof nombre === 'string' ? nombre.slice(0, 255) : null,
                            respuesta: TEXTO_CONFIRMACION,
                        })
                    } else {
                        await this.procesarMensaje(mensaje)
                    }
                }
            }
        }
    }
}

export default WebhookService
