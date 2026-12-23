# Deployment

Nothing has been published. No server, repository or account was changed.

## GitHub Pages

1. Create a repository and push this folder to `main`.
2. Settings > Pages > Source: GitHub Actions.
3. `.github/workflows/deploy.yml` tests, builds and publishes. Use the URL that the workflow prints, not the repository URL.
4. Optional: set the repository variable `VITE_API_URL` to a public HTTPS API address. Never put a key there.

The build uses relative paths, so any repository name works.

## API on a VPS (optional)

1. Inspect the server first: running services, Nginx sites, ports, disk, backups. Do not reuse old credentials.
2. Copy the project to its own folder. Create `.env` with new secrets and restrict it to its owner (`chmod 600 .env`).
3. Set `CORS_ORIGINS` to the exact Pages origin, for example `https://name.github.io`.
4. `docker compose up -d --build`. The API listens on 127.0.0.1:8000 only and the database has no public port.
5. Adapt `deploy/nginx-carbontwin.conf`, get a certificate, run `nginx -t`, then reload.
6. Behind Nginx every request reaches the API from one address, so the API's own limit is shared by all users. The Nginx limit works per visitor.
7. Back up the database volume and `.env`. To roll back, start the previous image and restore the database.

Create a database role with fewer rights than `postgres` before storing real data.

## Live traffic

Needs `PROJECT=real`, imported roads with `tracked = true`, `TOMTOM_API_KEY`, `TRAFFIC_COLLECTOR_ENABLED=true` and `TRAFFIC_RETENTION_AUTHORISED=true`. Set the last one only after TomTom's terms or a written answer allow storage. Then `docker compose --profile live up -d`. With 20 segments each hour it makes 14,880 requests in 31 days before retries; the budget stops it at 16,000. To stop it: `docker compose stop collector`.

Forecast on real data: `scripts/train_forecast.py --source postgis`. It refuses without `TRAFFIC_MODEL_TRAINING_AUTHORISED=true`, 8 weeks of history and 80 % coverage.
