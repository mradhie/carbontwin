FROM python:3.11-slim
WORKDIR /srv/backend
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libexpat1 && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.lock .
RUN pip install --no-cache-dir -r requirements.lock
COPY backend/app app
COPY backend/migrations migrations
COPY scripts ../scripts
COPY frontend/public/demo ../frontend/public/demo
RUN useradd -r app && mkdir -p /srv/data/private && chown -R app /srv/data
USER app
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
