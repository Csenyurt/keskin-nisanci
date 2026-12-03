FROM node:22-alpine
WORKDIR /app
# Her derlemede en güncel kod GitHub'dan alınır
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/server.js ./server.js
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/gate.html ./gate.html
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/kn-net.js ./kn-net.js
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/game.html ./game.html
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/tex/brick_c.jpg ./tex/brick_c.jpg
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/tex/brick_n.jpg ./tex/brick_n.jpg
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/tex/brick_r.jpg ./tex/brick_r.jpg
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/tex/plaster_c.jpg ./tex/plaster_c.jpg
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/tex/plaster_n.jpg ./tex/plaster_n.jpg
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/tex/plaster_r.jpg ./tex/plaster_r.jpg
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/tex/road_c.jpg ./tex/road_c.jpg
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/tex/road_n.jpg ./tex/road_n.jpg
ADD https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/main/tex/road_r.jpg ./tex/road_r.jpg
ENV PORT=3020
EXPOSE 3020
CMD ["node", "server.js"]
