FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -r sibyl
COPY src ./src
USER sibyl
CMD ["uvicorn","sibyl.app:app","--app-dir","src","--host","0.0.0.0","--port","8000","--no-access-log"]
