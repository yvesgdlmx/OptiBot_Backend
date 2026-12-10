CREATE TABLE IF NOT EXISTS contactos (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    telefono VARCHAR(15) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    nombre VARCHAR(255) NULL,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    actualizado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_contactos_telefono (telefono)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS conversaciones (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    contacto_id BIGINT UNSIGNED NOT NULL,
    numero_empresa_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    estado ENUM('bot', 'humano', 'cerrada') NOT NULL DEFAULT 'bot',
    ultimo_mensaje_en DATETIME(3) NOT NULL,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    actualizado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_conversaciones_contacto_numero (contacto_id, numero_empresa_id),
    KEY ix_conversaciones_ultimo_mensaje (ultimo_mensaje_en),
    CONSTRAINT fk_conversaciones_contacto FOREIGN KEY (contacto_id) REFERENCES contactos (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mensajes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    conversacion_id BIGINT UNSIGNED NOT NULL,
    id_meta VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL,
    mensaje_origen_id BIGINT UNSIGNED NULL,
    direccion ENUM('entrante', 'saliente') NOT NULL,
    tipo VARCHAR(32) NOT NULL DEFAULT 'text',
    contenido TEXT NOT NULL,
    procesamiento ENUM('recibido', 'pendiente', 'enviando', 'aceptado', 'fallido', 'incierto', 'simulado') NOT NULL,
    estado_entrega ENUM('enviado', 'fallido', 'entregado', 'leido') NULL,
    codigo_error INT NULL,
    intentos INT UNSIGNED NOT NULL DEFAULT 0,
    fecha_meta DATETIME(3) NULL,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    actualizado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_mensajes_meta (id_meta),
    UNIQUE KEY uq_mensajes_respuesta_origen (mensaje_origen_id),
    KEY ix_mensajes_conversacion_fecha (conversacion_id, creado_en, id),
    CONSTRAINT fk_mensajes_conversacion FOREIGN KEY (conversacion_id) REFERENCES conversaciones (id),
    CONSTRAINT fk_mensajes_origen FOREIGN KEY (mensaje_origen_id) REFERENCES mensajes (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS eventos_entrega (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    numero_empresa_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    id_meta VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    estado ENUM('enviado', 'fallido', 'entregado', 'leido') NOT NULL,
    fecha_meta DATETIME(3) NOT NULL,
    codigo_error INT NULL,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_eventos_meta_estado_fecha (numero_empresa_id, id_meta, estado, fecha_meta),
    KEY ix_eventos_meta (id_meta)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
