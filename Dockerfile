FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=10000 \
    ENABLE_ADMIN=false \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    MALLOC_ARENA_MAX=2

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 user
WORKDIR /app

COPY requirements.docker.txt .
RUN pip install --no-cache-dir -r requirements.docker.txt

COPY --chown=user:user app.py ./app.py
COPY --chown=user:user model/predictor.py ./model/predictor.py
COPY --chown=user:user model/weights/best.onnx ./model/weights/best.onnx
COPY --chown=user:user database/dpubm.sql ./database/dpubm.sql
COPY --chown=user:user templates/index.html ./templates/index.html
COPY --chown=user:user static/logo.png ./static/logo.png
COPY --chown=user:user static/css/style.css ./static/css/style.css
COPY --chown=user:user static/js/app.js ./static/js/app.js

RUN mkdir -p /app/static/uploads && chown -R user:user /app

USER user

EXPOSE 10000

CMD ["sh", "-c", "gunicorn --bind 0.0.0.0:${PORT:-10000} --workers 1 --threads 2 --timeout 120 app:app"]
