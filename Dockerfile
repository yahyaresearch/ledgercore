FROM node:24-alpine

WORKDIR /app
COPY package.json tsconfig.json ./
COPY migrations ./migrations
COPY supabase ./supabase
COPY src ./src
COPY web ./web
COPY tests ./tests

EXPOSE 4173
ENV HOST=0.0.0.0
ENV PORT=4173

CMD ["node", "src/main.ts"]
