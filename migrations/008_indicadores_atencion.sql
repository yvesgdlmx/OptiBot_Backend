CREATE TABLE eventos_atencion (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    conversacion_id BIGINT UNSIGNED NOT NULL,
    usuario_id BIGINT UNSIGNED NULL,
    mensaje_id BIGINT UNSIGNED NULL UNIQUE,
    accion ENUM('solicitud', 'tomar', 'liberar', 'resolver', 'bot', 'respuesta') NOT NULL,
    primera_respuesta_segundos DECIMAL(14,3) NULL,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY ix_atencion_fecha_usuario (creado_en, usuario_id),
    KEY ix_atencion_conversacion (conversacion_id, accion, id),
    CONSTRAINT fk_atencion_conversacion FOREIGN KEY (conversacion_id) REFERENCES conversaciones(id) ON DELETE CASCADE,
    CONSTRAINT fk_atencion_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
    CONSTRAINT fk_atencion_mensaje FOREIGN KEY (mensaje_id) REFERENCES mensajes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
