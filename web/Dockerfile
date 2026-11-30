# Guit Area — interface web : build Vite puis service statique nginx (proxy /api → moteur).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG VITE_USE_FIXTURE=0
ENV VITE_USE_FIXTURE=${VITE_USE_FIXTURE}
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
