# The UI only needs Vite sources and public sample assets.
FROM node:24-alpine AS frontend
WORKDIR /app/explorer
COPY explorer/package*.json ./
RUN --mount=type=secret,id=ca_bundle --mount=type=cache,id=vibegraph-npm,target=/root/.npm \
    if [ -f /run/secrets/ca_bundle ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca_bundle; fi && npm ci
# BuildKit mounts the source read-only. Only the compiled assets are retained.
RUN --mount=type=bind,source=explorer/index.html,target=/app/explorer/index.html \
    --mount=type=bind,source=explorer/vite.config.js,target=/app/explorer/vite.config.js \
    --mount=type=bind,source=explorer/src,target=/app/explorer/src \
    --mount=type=bind,source=explorer/public,target=/app/explorer/public \
    npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements-runtime.txt ./
RUN --mount=type=secret,id=ca_bundle \
    if [ -f /run/secrets/ca_bundle ]; then export PIP_CERT=/run/secrets/ca_bundle; fi && \
    pip install --no-cache-dir -r requirements-runtime.txt
COPY --chown=10001:10001 analyst/ ./analyst/
COPY --chown=10001:10001 teacher/ ./teacher/
COPY --chown=10001:10001 app/ ./app/
COPY --from=frontend --chown=10001:10001 /app/explorer/dist ./explorer/dist
USER 10001:10001
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
