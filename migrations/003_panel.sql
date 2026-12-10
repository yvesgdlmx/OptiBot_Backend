CREATE TABLE usuarios (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL,
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    rol ENUM('admin', 'reclutador') NOT NULL DEFAULT 'reclutador',
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    actualizado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_usuarios_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sesiones_usuario (
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    usuario_id BIGINT UNSIGNED NOT NULL,
    expira_en DATETIME(3) NOT NULL,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY ix_sesiones_expira (expira_en),
    CONSTRAINT fk_sesion_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE conversaciones
    ADD COLUMN usuario_id BIGINT UNSIGNED NULL,
    ADD COLUMN nota TEXT NULL,
    ADD CONSTRAINT fk_conversacion_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id);

ALTER TABLE mensajes
    ADD COLUMN usuario_id BIGINT UNSIGNED NULL,
    ADD COLUMN solicitud_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD UNIQUE KEY uq_mensaje_solicitud (solicitud_id),
    ADD CONSTRAINT fk_mensaje_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id);
