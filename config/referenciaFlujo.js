export const REFERENCIA_DOCUMENTO = {
    P00: {
        nota: '1 → P01; 2 → P02; 3 → P04; 4 → P05; 0 → M00. Mostrar solo turnos activos; conservar numeración fija.',
        titulo: 'Producción: información general',
        texto: 'OPERADOR DE PRODUCCIÓN\nEmpleo permanente, no temporal. Turnos fijos, no rotativos. Pago semanal.\nPrimer mes: $2,226.00 + $222.60 en vales de despensa.\nPlanta: $2,310.00 + $231.00 en vales de despensa.\nPrestaciones superiores: vales 10%, fondo de ahorro 10%, bono de puntualidad, bonos de productividad, bono de capacitación, capacitación pagada, día de cumpleaños y regalía de armazón. Bono de permanencia: $1,000.00. Bono por recomendado: $3,000.00.\nPrestaciones de ley: IMSS, INFONAVIT, FONACOT, vacaciones, prima vacacional, aguinaldo y PTU.\n¿Qué turno te interesa? 1. Matutino  2. Vespertino  3. Nocturno lunes a viernes  4. Nocturno fin de semana  0. Menú principal',
    },
    L10: {
        nota: '1 → P20; 2 → L00; 3 → M00.',
        titulo: 'Requisitos',
        texto: 'Experiencia en intendencia, trabajo en equipo, organización, discreción y disponibilidad para el turno seleccionado. Documentación: RFC, INE vigente y comprobante de estudios (mínimo primaria).\n1. ¿Cómo postularme?  2. Otro turno  3. Menú principal',
    },
    L00: {
        nota: '1 → L01; 2 → L02; 3 → L04; 4 → L05; 0 → M00. Mostrar solo turnos activos; conservar numeración fija.',
        titulo: 'Intendencia',
        texto: 'INTENDENCIA\nPago semanal: $2,310.00 + $231.00 en vales de despensa.\nPrestaciones superiores: vales 10%, fondo de ahorro 10%, bono de puntualidad, día de cumpleaños y regalía de armazón. Bono de permanencia: $1,000.00. Bono por recomendado: $3,000.00.\nPrestaciones de ley: IMSS, INFONAVIT, FONACOT, vacaciones, prima vacacional, aguinaldo y PTU.\n¿Qué turno te interesa? 1. Matutino  2. Vespertino  3. Nocturno lunes a viernes  4. Nocturno fin de semana  0. Menú principal',
    },
    T01: {
        nota: '1 → T10; 2 → T20; 3 → T00; 4 → M00.',
        titulo: 'Vespertino',
        texto: 'Lunes a sábado de 14:25 a 21:30 h.\n1. Requisitos  2. ¿Cómo postularme?  3. Otro turno  4. Menú principal',
    },
    P04: {
        nota: '1 → P10; 2 → P20; 3 → P00; 4 → M00.',
        titulo: 'Nocturno regular',
        texto: 'Lunes a viernes de 22:00 a 06:00 h del día siguiente. Sin entrada sábado y domingo. Turno fijo.\n1. Consultar requisitos  2. ¿Cómo postularme?\n3. Consultar otro turno  4. Menú principal',
    },
    V00: {
        nota: '1 → P00; 2 → T00; 3 → L00; 0 → M00. Mostrar únicamente áreas activas, conservando sus identificadores.',
        titulo: 'Vacantes',
        texto: '¡Conoce nuestras vacantes disponibles! ¿En qué área te gustaría trabajar?\n1. Producción\n2. Mantenimiento\n3. Intendencia\n0. Menú principal',
    },
    T02: {
        nota: '1 → T10; 2 → T20; 3 → T00; 4 → M00.',
        titulo: 'Fin de semana',
        texto: 'Viernes, sábado y lunes de 22:00 a 06:00 h; domingo de 20:00 a 06:00 h. Salida al día siguiente.\n1. Requisitos  2. ¿Cómo postularme?  3. Otro turno  4. Menú principal',
    },
    T00: {
        nota: '1 → T01; 2 → T02; 0 → M00. Mostrar solo turnos activos; vigencia administrada por RH.',
        titulo: 'Técnico en mantenimiento',
        texto: 'Sueldo mensual: $16,500.00. Bonos de productividad semanales conforme a las políticas generales; bono KPI semanal según desempeño individual evaluado por el jefe directo. Bono por recomendado: $3,000.00. Prestaciones de ley y superiores. No aplica bono de permanencia.\n¿Qué turno te interesa?\n1. Vespertino  2. Nocturno de fin de semana  0. Menú principal',
    },
    I02: {
        nota: 'Emitir únicamente tras envío confirmado. RH indica conservación de incapacidades por una semana; IT debe definir alcance y borrado.',
        titulo: 'Acuse',
        texto: 'Tu notificación de incapacidad ha sido recibida. Recuerda entregar el documento original en las oficinas de RH dentro de las 24 horas posteriores a su expedición. Este acuse no implica validación médica ni recepción del original.\nEscribe MENÚ para regresar.',
    },
    C02: {
        nota: 'Solo tras envío confirmado. Plazo pendiente de confirmación por RH; no anunciarlo hasta validarlo.',
        titulo: 'Acuse de solicitud',
        texto: 'Tu solicitud de constancia laboral ha sido recibida. La entrega es presencial al interesado en recepción de la empresa.\nEscribe MENÚ para regresar.',
    },
    M00: {
        nota: '1 → V00; 2 → P20; 3 → I00; 4 → C00; 5 → H00.',
        titulo: 'Bienvenida',
        texto: '¡Hola! Bienvenido(a) a Laboratorio Optimex. Soy OptiBot, tu asistente virtual. ¿En qué podemos ayudarte hoy?\n1. Vacantes disponibles\n2. Información sobre el proceso de contratación\n3. Notificar una incapacidad\n4. Solicitar una constancia laboral\n5. Contactar a Recursos Humanos\nEscribe el número de tu elección.',
    },
    P03: {
        nota: 'redirigir P03 → P00 si existe una referencia anterior.',
        titulo: 'Nodo anterior (retirado)',
        texto: 'No mostrar al usuario. La selección nocturna ahora se realiza directamente en el menú de turnos.',
    },
    L04: {
        nota: '1 → L10; 2 → P20; 3 → L00; 4 → M00.',
        titulo: 'Nocturno regular',
        texto: 'Lunes a viernes de 22:00 a 06:00 h del día siguiente. Sin entrada sábado y domingo.\n1. Consultar requisitos  2. ¿Cómo postularme?\n3. Consultar otro turno  4. Menú principal',
    },
    P02: {
        nota: '1 → P10; 2 → P20; 3 → P00; 4 → M00.',
        titulo: 'Vespertino',
        texto: 'Lunes a sábado, 14:25 a 21:30 h. Descanso: domingo. Turno fijo, empleo permanente.\n1. Consultar requisitos  2. ¿Cómo postularme?\n3. Consultar otro turno  4. Menú principal',
    },
    H00: {
        nota: 'Escalamiento humano pendiente de bandeja, responsable y plazo. No prometer transferencia hasta configurarla.',
        titulo: 'Contacto con RH',
        texto: 'El horario de atención de Recursos Humanos es de lunes a viernes de 09:00 a 17:00 h.\nEscribe MENÚ para regresar.',
    },
    L05: {
        nota: '1 → L10; 2 → P20; 3 → L00; 4 → M00.',
        titulo: 'Nocturno de fin de semana',
        texto: 'Viernes, sábado y lunes: 22:00 a 06:00 h; domingo: 20:00 a 06:00 h. Salidas al día siguiente. Sin entrada martes, miércoles y jueves.\n1. Consultar requisitos  2. ¿Cómo postularme?\n3. Consultar otro turno  4. Menú principal',
    },
    P01: {
        nota: '1 → P10; 2 → P20; 3 → P00; 4 → M00.',
        titulo: 'Matutino',
        texto: 'Lunes a sábado, 06:30 a 14:22 h. Descanso: domingo. Turno fijo, empleo permanente.\n1. Consultar requisitos  2. ¿Cómo postularme?\n3. Consultar otro turno  4. Menú principal',
    },
    F00: {
        nota: 'Activar por intención de reportar faltas; no registrar como incapacidad.',
        titulo: 'Faltas e inasistencias',
        texto: 'Si no puedes asistir, comunícalo directamente a tu supervisor. El seguimiento de las faltas corresponde al supervisor de cada área; RH recibe las notificaciones correspondientes. Este chat no sustituye el aviso al supervisor ni justifica una inasistencia.\nEscribe MENÚ para regresar.',
    },
    C01: {
        nota: 'Capturar datos por separado, seleccionar tipo, confirmar solicitud y canalizar a Elena Rangel. No conservar datos en el bot sin autorización; definir transferencia antes de activar.',
        titulo: 'Datos y tipo de constancia',
        texto: 'Indica tu número de nómina y nombre completo.\n¿Qué tipo de constancia necesitas?\n1. Vigencia laboral  2. Guardería  3. Banco / trámites bancarios  4. Escolar',
    },
    L03: {
        nota: 'redirigir L03 → L00 si existe una referencia anterior.',
        titulo: 'Nodo anterior (retirado)',
        texto: 'No mostrar al usuario. La selección nocturna ahora se realiza directamente en el menú de turnos.',
    },
    P10: {
        nota: '1 → P20; 2 → P00; 3 → M00.',
        titulo: 'Requisitos',
        texto: 'Experiencia mínima de un año en producción; habilidad manual, trabajo en equipo, manejo básico de herramientas y organización. Documentación: RFC, certificado de secundaria e INE vigente.\n1. ¿Cómo postularme?  2. Otro turno  3. Menú principal',
    },
    P20: {
        nota: '1 → V00; 2 → M00. Para mantenimiento usar T20.',
        titulo: 'Postulación presencial',
        texto: 'Preséntate con tu solicitud de empleo elaborada y copia de INE, de lunes a viernes de 10:00 a 14:00 y de 16:00 a 17:00 h.\nCapulín #1986, Col. Los Robles, Zapopan, Jalisco. ¡Te esperamos!\n1. Consultar vacantes  2. Menú principal',
    },
    P05: {
        nota: '1 → P10; 2 → P20; 3 → P00; 4 → M00.',
        titulo: 'Nocturno de fin de semana',
        texto: 'Viernes, sábado y lunes: 22:00 a 06:00 h. Domingo: 20:00 a 06:00 h. Las salidas son al día siguiente. Sin entrada martes, miércoles y jueves. Turno fijo.\n1. Consultar requisitos  2. ¿Cómo postularme?\n3. Consultar otro turno  4. Menú principal',
    },
    L01: {
        nota: '1 → L10; 2 → P20; 3 → L00; 4 → M00.',
        titulo: 'Matutino',
        texto: 'Lunes a sábado, 06:30 a 14:22 h. Descanso: domingo.\n1. Consultar requisitos  2. ¿Cómo postularme?\n3. Consultar otro turno  4. Menú principal',
    },
    I00: {
        nota: '1 → I01; 2 → M00. Habilitar solo después de validar privacidad y acceso.',
        titulo: 'Notificación de incapacidad',
        texto: 'Puedes notificar tu incapacidad a Recursos Humanos por este medio. La notificación no sustituye la entrega del original. Debes entregarlo en las oficinas de RH dentro de las 24 horas posteriores a su expedición.\n1. Continuar  2. Menú principal',
    },
    L02: {
        nota: '1 → L10; 2 → P20; 3 → L00; 4 → M00.',
        titulo: 'Vespertino',
        texto: 'Lunes a sábado, 14:25 a 21:30 h. Descanso: domingo.\n1. Consultar requisitos  2. ¿Cómo postularme?\n3. Consultar otro turno  4. Menú principal',
    },
    T20: {
        nota: '1 → V00; 2 → M00. Conservar modalidad CV; confirmar si también se admite entrevista presencial y sus documentos de ingreso.',
        titulo: 'Postulación técnica',
        texto: 'Envía tu CV al correo Leticia.flores@laboptimex.com.\n1. Vacantes  2. Menú principal',
    },
    T10: {
        nota: '1 → T20; 2 → T00; 3 → M00.',
        titulo: 'Perfil técnico',
        texto: 'Carrera técnica industrial o afín. La vacante corresponde a un perfil técnico, no de ingeniería. Documentación: RFC, INE vigente y comprobante de carrera técnica. Experiencia en mantenimiento correctivo y preventivo; diagnóstico eléctrico, mecánico, hidráulico, neumático y electromecánico; montaje y desmontaje de componentes, interpretación de planos, instrumentos de medición, automatización y control industrial.\n1. Postularme  2. Otro turno  3. Menú principal',
    },
    C00: {
        nota: '1 → C01; 2 → M00.',
        titulo: 'Constancia laboral',
        texto: '¿Necesitas una constancia laboral? Puedes solicitarla por este medio.\n1. Solicitar constancia  2. Menú principal',
    },
    I01: {
        nota: 'Solicitar campos por separado; verificar formato y presencia del archivo. Mostrar resumen y pedir confirmación antes de enviar. Canal: plataforma; destinatarias Alicia Franco y Dennys Ibarra. Si falla, no emitir acuse de recepción.',
        titulo: 'Captura y envío',
        texto: 'Indica tu número de empleado.\nIndica tu nombre completo.\nAdjunta una fotografía JPG de la incapacidad, completa y legible.',
    },
}
