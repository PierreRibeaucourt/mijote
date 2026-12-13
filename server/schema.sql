-- Mijote : base MariaDB du serveur o2switch. Relançable sans risque (php bin/schema.php).

-- Comptes. « seq » compte les écritures du compte : c'est le curseur de synchro.
-- Un compte venu de Supabase garde son identifiant ; il n'a pas de mot de passe tant qu'on ne l'a
-- pas tapé une fois (son appareil s'est connecté avec sa session Supabase).
CREATE TABLE IF NOT EXISTS users (
  id         CHAR(36)        NOT NULL PRIMARY KEY,
  email      VARCHAR(190)    NOT NULL UNIQUE,
  pass_hash  VARCHAR(255)    NULL,
  seq        BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE users MODIFY pass_hash VARCHAR(255) NULL;

-- Sessions : seule l'empreinte du jeton est gardée, jamais le jeton.
CREATE TABLE IF NOT EXISTS tokens (
  hash       BINARY(32)   NOT NULL PRIMARY KEY,
  user_id    CHAR(36)     NOT NULL,
  agent      VARCHAR(200) NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  used_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY tokens_user (user_id),
  CONSTRAINT tokens_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Un objet de l'app (recette, magasin, article, repas...) par ligne, rangé dans une collection.
CREATE TABLE IF NOT EXISTS records (
  user_id    CHAR(36)        CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  id         VARCHAR(255)    NOT NULL,
  collection VARCHAR(40)     NOT NULL,
  data       LONGTEXT        NOT NULL,
  deleted    TINYINT(1)      NOT NULL DEFAULT 0,
  seq        BIGINT UNSIGNED NOT NULL,
  updated_at DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, id),
  KEY records_seq (user_id, seq),
  CONSTRAINT records_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Codes à usage unique : invitation (créer un compte) ou remise du mot de passe d'un compte.
CREATE TABLE IF NOT EXISTS codes (
  hash       BINARY(32)              NOT NULL PRIMARY KEY,
  kind       ENUM('invite', 'reset') NOT NULL,
  email      VARCHAR(190)            NULL,
  created_at DATETIME                NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME                NOT NULL,
  used_at    DATETIME                NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Essais ratés (connexion, code), pour freiner qui devinerait un mot de passe.
CREATE TABLE IF NOT EXISTS attempts (
  id    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ip    VARCHAR(45)     NOT NULL,
  email VARCHAR(190)    NULL,
  at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY attempts_ip (ip, at),
  KEY attempts_email (email, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
