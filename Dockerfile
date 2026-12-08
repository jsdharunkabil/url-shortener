FROM node:20-alpine
WORKDIR /app

# Copy package files first so Docker caches the install layer
COPY package*.json ./
RUN npm ci --omit=dev

# Then copy the app code
COPY src ./src
COPY db ./db

ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]