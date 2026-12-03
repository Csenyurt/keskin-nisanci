FROM node:22-alpine
WORKDIR /app
# Dosyalar doğrudan GitHub deposundan (docker-compose'daki git adresi) gelir
COPY server.js gate.html kn-net.js game.html ./
COPY tex ./tex
ENV PORT=3020
EXPOSE 3020
CMD ["node", "server.js"]
