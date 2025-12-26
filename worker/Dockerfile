FROM mcr.microsoft.com/playwright/python:v1.49.1-jammy

WORKDIR /app

# Python deps for scraper
COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

# Worker deps
COPY worker/requirements.txt /app/worker/requirements.txt
RUN pip install --no-cache-dir -r /app/worker/requirements.txt

# Copy scraper sources + worker
COPY scraper.py /app/scraper.py
COPY scraper_runner.py /app/scraper_runner.py
COPY worker/app.py /app/worker/app.py

ENV PYTHONUNBUFFERED=1
EXPOSE 8000

CMD ["python", "-m", "uvicorn", "worker.app:app", "--host", "0.0.0.0", "--port", "8000"]
