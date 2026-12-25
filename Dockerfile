# Single-process image: Node server + built frontend. Run ONE instance (the simulator and rooms are in memory).
FROM node:24-slim AS build
WORKDIR /app
COPY frontend/package*.json frontend/
RUN npm --prefix frontend ci
COPY frontend frontend
COPY shared shared
RUN npm --prefix frontend run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8787
COPY server/package*.json server/
RUN npm --prefix server ci --omit=dev
COPY shared shared
COPY server/src server/src
COPY server/migrations server/migrations
COPY server/tsconfig.json server/
COPY --from=build /app/frontend/dist frontend/dist
USER node
EXPOSE 8787
WORKDIR /app/server
CMD ["npm", "start"]
