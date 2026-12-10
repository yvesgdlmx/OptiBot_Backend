CREATE TABLE IF NOT EXISTS vacantes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    clave VARCHAR(40) NOT NULL,
    nombre VARCHAR(120) NOT NULL,
    activa TINYINT(1) NOT NULL DEFAULT 1,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    actualizado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_vacantes_clave (clave)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO vacantes (clave, nombre) VALUES ('produccion', 'Producción'), ('limpieza', 'Limpieza')
ON DUPLICATE KEY UPDATE clave = VALUES(clave);

CREATE TABLE IF NOT EXISTS sesiones_reclutamiento (
    conversacion_id BIGINT UNSIGNED NOT NULL,
    paso VARCHAR(40) NOT NULL DEFAULT 'vacante',
    vacante_id BIGINT UNSIGNED NULL,
    datos JSON NULL,
    consentimiento_en DATETIME(3) NULL,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    actualizado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (conversacion_id),
    CONSTRAINT fk_sesiones_conversacion FOREIGN KEY (conversacion_id) REFERENCES conversaciones (id),
    CONSTRAINT fk_sesiones_vacante FOREIGN KEY (vacante_id) REFERENCES vacantes (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS postulaciones (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    registro_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    contacto_id BIGINT UNSIGNED NOT NULL,
    conversacion_id BIGINT UNSIGNED NOT NULL,
    vacante_id BIGINT UNSIGNED NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    ciudad VARCHAR(120) NOT NULL,
    experiencia TEXT NOT NULL,
    disponibilidad VARCHAR(500) NOT NULL,
    consentimiento_en DATETIME(3) NOT NULL,
    estado VARCHAR(40) NOT NULL DEFAULT 'pendiente_revision',
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    actualizado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_postulaciones_registro (registro_id),
    KEY ix_postulaciones_estado (estado),
    CONSTRAINT fk_postulaciones_contacto FOREIGN KEY (contacto_id) REFERENCES contactos (id),
    CONSTRAINT fk_postulaciones_conversacion FOREIGN KEY (conversacion_id) REFERENCES conversaciones (id),
    CONSTRAINT fk_postulaciones_vacante FOREIGN KEY (vacante_id) REFERENCES vacantes (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE mensajes ADD COLUMN es_acuse_derivacion TINYINT(1) NOT NULL DEFAULT 0;
