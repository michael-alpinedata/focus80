FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.ts App.tsx app.json tsconfig.json ./
COPY assets ./assets
COPY components ./components
COPY lib ./lib

# Export static web bundle without baking environment-specific Supabase values.
RUN npx expo export --platform web \
  && grep -q "</head>" dist/index.html \
  && sed -i 's|</head>|<script src="/env-config.js"></script></head>|' dist/index.html

FROM nginx:1.27-alpine AS runtime
RUN apk add --no-cache jq

COPY --from=builder /app/dist /usr/share/nginx/html
COPY docker/nginx.conf.template /etc/nginx/nginx.template
COPY docker/docker-entrypoint.sh /docker-entrypoint.sh

RUN sed -i 's/\r$//' /docker-entrypoint.sh /etc/nginx/nginx.template \
  && chmod +x /docker-entrypoint.sh \
  && printf 'window.__FOCUS80_ENV__ = {};\n' > /usr/share/nginx/html/env-config.js

ENV PORT=8080
EXPOSE 8080

ENTRYPOINT ["/docker-entrypoint.sh"]
