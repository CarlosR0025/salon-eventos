# Sistema de salón de eventos, comida e inflables

Proyecto final de Sistemas de Información.
Aplicación web en Node.js (Express + EJS) con base de datos MySQL, en contenedores Docker.

## Requisitos

- Docker Desktop

## Cómo ejecutarlo

1. Clonar el repositorio y entrar a la carpeta.
2. Crear el archivo de configuración a partir del ejemplo y poner una contraseña y un secreto:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Levantar los contenedores (app Node.js + MySQL):

   ```powershell
   docker compose up -d --build
   ```

   La primera vez, MySQL crea la base `salon_eventos` con el script `db/salon_eventos.sql`.

4. Abrir http://localhost:4000

## Contenedores

| Servicio | Contenedor | Puerto |
|---|---|---|
| Aplicación Node.js | `salon_app` | 4000 |
| MySQL 8 | `salon_db` | 3307 → 3306 |

## Seguridad

- Contraseñas guardadas con hash bcrypt.
- Acceso con JWT en cookie httpOnly.
- Cada ruta valida el perfil del usuario (admin, cajero, cocina, limpieza).
