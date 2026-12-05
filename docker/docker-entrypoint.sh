#!/bin/sh
set -eu

PORT="${PORT:-8080}"
export PORT

URL="${EXPO_PUBLIC_SUPABASE_URL:-}"
ANON_KEY="${EXPO_PUBLIC_SUPABASE_ANON_KEY:-}"

if [ -z "$URL" ] || [ -z "$ANON_KEY" ]; then
  echo "WARNING: EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY is empty at container startup." >&2
fi

JSON_PAYLOAD=$(jq -cn \
  --arg url "$URL" \
  --arg key "$ANON_KEY" \
  '{EXPO_PUBLIC_SUPABASE_URL: $url, EXPO_PUBLIC_SUPABASE_ANON_KEY: $key}')

printf 'window.__FOCUS80_ENV__ = %s;\n' "$JSON_PAYLOAD" > /usr/share/nginx/html/env-config.js

envsubst '${PORT}' < /etc/nginx/nginx.template > /etc/nginx/conf.d/default.conf

exec nginx -g 'daemon off;'
