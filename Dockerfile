FROM node:24-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Python ML dependencies
COPY ml/requirements.txt ./ml/requirements.txt
RUN python3 -m pip install --no-cache-dir --break-system-packages -r ml/requirements.txt

# Node dependencies (frontend build + backend runtime)
COPY package*.json ./
COPY server/package*.json ./server/
RUN npm ci && npm --prefix server ci --omit=dev

# Copy source and build frontend + train ML artifacts
COPY . .
RUN npm run build && python3 ml/train.py

ENV NODE_ENV=production
ENV PORT=4000
ENV PYTHON_BIN=python3
ENV CORS_ORIGIN=*

EXPOSE 4000

CMD ["node", "server/index.js"]
