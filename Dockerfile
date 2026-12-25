# Single-process image: Node server + built frontend. Run ONE instance (the simulator and rooms are in memory).
FROM node:24-slim AS build
WORKDIR /app
COPY frontend/package*.json frontend/
RUN npm --prefix frontend ci
COPY frontend frontend
COPY worker/src/playerStats.ts worker/src/playerStats.ts
RUN npm --prefix frontend run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8787
COPY worker/package*.json worker/
RUN npm --prefix worker ci --omit=dev
COPY worker/src worker/src
COPY worker/migrations worker/migrations
COPY worker/tsconfig.json worker/
COPY --from=build /app/frontend/dist frontend/dist
USER node
EXPOSE 8787
WORKDIR /app/worker
CMD ["npm", "start"]
