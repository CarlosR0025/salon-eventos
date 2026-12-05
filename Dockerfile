# Imagen de la aplicación Node.js (lógica de negocio)
FROM node:22-alpine

# Zona horaria de México: la app calcula "hoy" con la hora local
RUN apk add --no-cache tzdata
ENV TZ=America/Mexico_City
ENV NODE_ENV=production

WORKDIR /app

# Primero solo las dependencias, para aprovechar la caché de Docker
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Después el código de la aplicación
COPY src ./src

EXPOSE 4000

CMD ["node", "src/app.js"]
