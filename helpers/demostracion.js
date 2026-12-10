export function esTelefonoDemo(telefono) {
    return typeof telefono === 'string' && /^DEMO-\d{6}$/.test(telefono)
}
