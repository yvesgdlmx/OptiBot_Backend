import { obtenerDestinatarioAutorizado } from '../helpers/destinatarios.js'
import { esTelefonoDemo } from '../helpers/demostracion.js'

class WhatsAppService {
    constructor(configuracion, realizarPeticion = fetch) {
        this.configuracion = configuracion
        this.realizarPeticion = realizarPeticion
    }

    async enviarTexto(destinatario, texto) {
        if (esTelefonoDemo(destinatario)) {
            return { simulado: true }
        }
        if (this.configuracion.modo === 'mock') {
            return { simulado: true }
        }

        const telefonoAutorizado = obtenerDestinatarioAutorizado(
            destinatario,
            this.configuracion.destinatarios,
        )

        if (!telefonoAutorizado) {
            throw new Error('Destinatario fuera de la lista de prueba')
        }

        // Las opciones HTTP y las claves del cuerpo conservan el formato de fetch y Meta.
        const respuesta = await this.realizarPeticion(
            `https://graph.facebook.com/${this.configuracion.versionGraph}/${this.configuracion.idNumeroTelefono}/messages`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${this.configuracion.tokenAcceso}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    to: telefonoAutorizado,
                    type: 'text',
                    text: { body: texto },
                }),
                signal: AbortSignal.timeout(10000),
            },
        )

        if (!respuesta.ok) {
            const detalle = await respuesta.json().catch(() => ({}))
            const error = new Error(`Meta rechazó el envío (HTTP ${respuesta.status})`)

            error.estadoHttp = respuesta.status
            error.codigoMeta = Number.isInteger(detalle.error?.code)
                ? detalle.error.code
                : undefined
            error.subcodigoMeta = Number.isInteger(detalle.error?.error_subcode)
                ? detalle.error.error_subcode
                : undefined

            throw error
        }

        const resultado = await respuesta.json()

        if (!resultado.messages?.[0]?.id) {
            throw new Error('Meta no confirmó el identificador del envío')
        }

        return { id: resultado.messages[0].id }
    }
}

export default WhatsAppService
