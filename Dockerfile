FROM node:24-alpine AS frontend
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    WITHLOVE_DB_PATH=/data/withlove.sqlite3 \
    WITHLOVE_SECURE_COOKIE=true
COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt \
    && useradd --create-home --uid 10001 withlove \
    && mkdir -p /data && chown withlove:withlove /data
COPY --chown=withlove:withlove backend/ /app/backend/
COPY --from=frontend --chown=withlove:withlove /build/frontend/build /app/frontend/build
USER withlove
VOLUME ["/data"]
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "backend.server:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
