FROM node:22-alpine
WORKDIR /app
# En son güncellemenin kimliği alınır (her güncellemede değişir, böylece eski dosya kalmaz)
ADD https://api.github.com/repos/Csenyurt/keskin-nisanci/commits/main /tmp/surum.json
# Dosyalar o güncellemeye sabitlenmiş adresten indirilir (GitHub önbelleğine takılmaz)
RUN node -e "const fs=require('fs');const sha=JSON.parse(fs.readFileSync('/tmp/surum.json','utf8')).sha;console.log('Surum',sha);fs.mkdirSync('tex',{recursive:true});(async()=>{for(const f of 'server.js gate.html kn-net.js game.html tex/brick_c.jpg tex/brick_n.jpg tex/brick_r.jpg tex/plaster_c.jpg tex/plaster_n.jpg tex/plaster_r.jpg tex/road_c.jpg tex/road_n.jpg tex/road_r.jpg '.trim().split(/\s+/)){const r=await fetch('https://raw.githubusercontent.com/Csenyurt/keskin-nisanci/'+sha+'/'+f);if(!r.ok)throw new Error(f+' '+r.status);fs.writeFileSync(f,Buffer.from(await r.arrayBuffer()));console.log('indirildi',f);}})().catch(e=>{console.error(e);process.exit(1);});"
ENV PORT=3020
EXPOSE 3020
CMD ["node", "server.js"]
