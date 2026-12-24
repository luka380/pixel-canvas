FROM node:24-alpine AS packages
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/

FROM packages AS build
RUN npm ci --ignore-scripts --no-fund --no-audit
COPY . .
RUN npm run build

# Only what the server needs to run
FROM packages AS libraries
RUN npm ci --omit=dev --workspace backend --ignore-scripts --no-fund --no-audit

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=libraries /app/node_modules node_modules
COPY --from=build /app/shared/package.json shared/
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/backend/package.json backend/
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/frontend/dist frontend/dist
USER node
# Without a shell or npm in between, so that the server hears when it has to stop.
CMD ["node", "backend/dist/main.js"]
