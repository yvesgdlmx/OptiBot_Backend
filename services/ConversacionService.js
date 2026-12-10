import { normalizarTelefono } from '../helpers/destinatarios.js'

class ConversacionService {
    constructor({ historial, cliente, registrador = console, reclutamiento = null }) {
        this.historial = historial
        this.cliente = cliente
        this.registrador = registrador
        this.reclutamiento = reclutamiento
    }

    async atenderMensaje({ mensaje, idNumeroEmpresa, nombre, respuesta }) {
        const fecha = new Date(Number(mensaje.timestamp) * 1000)
        const { idRespuesta, textoRespuesta } = await this.historial.guardarEntrada({
            telefono: normalizarTelefono(mensaje.from),
            nombre,
            idNumeroEmpresa,
            idMeta: mensaje.id,
            texto: mensaje.text.body,
            fecha,
            respuesta,
            resolverRespuesta: this.reclutamiento
                ? (contexto) =>
                      this.reclutamiento.resolver({ ...contexto, texto: mensaje.text.body, fecha })
                : null,
        })

        if (!idRespuesta || !(await this.historial.reservarRespuesta(idRespuesta))) {
            return
        }

        let resultado

        try {
            resultado = await this.cliente.enviarTexto(mensaje.from, textoRespuesta ?? respuesta)
        } catch (error) {
            await this.historial.registrarFallo(idRespuesta, error)
            throw error
        }

        // Separar el envio de su confirmacion: si falla MySQL despues de enviar,
        // no marcar como reintentable una respuesta que Meta pudo aceptar.
        await this.historial.confirmarEnvio(idRespuesta, resultado)
        this.registrador.info('Mensaje y respuesta guardados en MySQL.')
    }

    async registrarEstado({ estado, idNumeroEmpresa }) {
        const equivalencias = {
            sent: 'enviado',
            delivered: 'entregado',
            read: 'leido',
            failed: 'fallido',
        }
        const nombreEstado = equivalencias[estado.status]
        const fecha = new Date(Number(estado.timestamp) * 1000)

        if (!nombreEstado || typeof estado.id !== 'string' || !Number.isFinite(fecha.getTime())) {
            return
        }

        await this.historial.guardarEstado({
            idNumeroEmpresa,
            idMeta: estado.id,
            estado: nombreEstado,
            fecha,
            codigoError: estado.errors?.find((error) => Number.isInteger(error.code))?.code ?? null,
        })
    }
}

export default ConversacionService
