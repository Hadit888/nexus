import { createServer } from 'node:http';
import { createApp } from './api/app.mjs';

const app = createApp();
const port = Number(process.env.PORT || 4174);
const host = process.env.HOST || '127.0.0.1';
const server = createServer(async (req,res) => {
  try {
    let data = '';
    if (req.method === 'POST') {
      req.setEncoding('utf8');
      for await (const chunk of req) {
        data += chunk;
        if (data.length > 1024) {
          res.writeHead(413,{'Connection':'close'});
          res.end();
          return;
        }
      }
    }
    const result = await app({method:req.method,path:req.url,headers:req.headers,body:data});
    res.writeHead(result.status,Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
server.requestTimeout = 15000;
server.headersTimeout = 10000;
server.listen(port,host,() => console.log('AlvaroFi · http://'+host+':'+port));
