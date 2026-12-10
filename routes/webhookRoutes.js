import express from 'express'
import { crearVerificadorFirma } from '../middleware/verificarFirmaMeta.js'
import { verificarSuscripcion, recibirEvento } from '../controllers/webhookController.js'
import WebhookService from '../services/WebhookService.js'
import WhatsAppService from '../services/WhatsAppService.js'

const crearWebhookRoutes = ({
    configuracion,
    cliente = new WhatsAppService(configuracion),
    conversaciones = null,
    registrador = console,
}) => {
    const router = express.Router()
    if (configuracion.baseDatos?.modo === 'mysql' && !conversaciones) {
        throw new Error('La persistencia MySQL requiere el servicio de conversaciones')
    }
    const webhooks = new WebhookService({ configuracion, cliente, conversaciones, registrador })

    router.get('/', (req, res) => verificarSuscripcion(req, res, configuracion))

    // Conservar el mismo servicio entre eventos para no perder la deduplicacion.
    // La firma se verifica sobre los bytes originales, antes de interpretar JSON.
    router.post(
        '/',
        express.raw({ type: 'application/json', limit: '1mb' }),
        crearVerificadorFirma(configuracion.secretoAplicacion),
        (req, res) => recibirEvento(req, res, webhooks, registrador),
    )

    return router
}

export default crearWebhookRoutes
