FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node package.json server.mjs ./
COPY --chown=node:node api ./api
COPY --chown=node:node src ./src
COPY --chown=node:node data ./data
COPY --chown=node:node web ./web
COPY --chown=node:node backend ./backend
USER node
ENV HOST=0.0.0.0 PORT=4174
EXPOSE 4174
HEALTHCHECK --interval=30s --timeout=4s CMD node -e "fetch('http://127.0.0.1:4174/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","server.mjs"]
