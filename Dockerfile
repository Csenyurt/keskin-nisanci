FROM node:22-alpine
WORKDIR /app
# Her derlemede en güncel kod GitHub'dan alınır
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/server.js ./server.js
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/gate.html ./gate.html
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/kn-net.js ./kn-net.js
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/game.html ./game.html
ENV PORT=3020
EXPOSE 3020
CMD ["node", "server.js"]
