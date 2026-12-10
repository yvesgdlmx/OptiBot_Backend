export function normalizarTelefono(telefono) {
    // WhatsApp puede entregar numeros mexicanos con el prefijo historico 521.
    // Para enviar con Cloud API usamos 52 seguido de los diez digitos nacionales.
    if (/^521\d{10}$/.test(telefono)) {
        return `52${telefono.slice(3)}`
    }

    return telefono
}

export function obtenerDestinatarioAutorizado(telefono, destinatarios) {
    const telefonoNormalizado = normalizarTelefono(telefono)

    // Sin lista de pruebas, se permite atender a cualquier numero.
    if (destinatarios.length === 0) {
        return telefonoNormalizado
    }

    const autorizado = destinatarios.some((destinatario) => {
        return normalizarTelefono(destinatario) === telefonoNormalizado
    })

    return autorizado ? telefonoNormalizado : undefined
}