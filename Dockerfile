FROM node:24-alpine

WORKDIR /app
COPY package.json tsconfig.json ./
COPY migrations ./migrations
COPY supabase ./supabase
COPY src ./src
COPY web ./web
COPY tests ./tests

RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 4173
ENV HOST=0.0.0.0
ENV PORT=4173
ENV LEDGERCORE_DB_PATH=/app/data/ledgercore.sqlite

VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:4173/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/main.ts"]
