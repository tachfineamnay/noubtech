# STAGING UNIQUEMENT, jamais en production : reçoit les codes OTP et les écrit dans le journal du conteneur.
# Permet de se connecter au staging sans fournisseur SMS. Variable requise : OTP_HTTP_TOKEN.
FROM node:24-alpine
USER node
EXPOSE 8080
CMD ["node", "-e", "require('http').createServer((q,s)=>{let b='';q.on('data',d=>{b+=d;if(b.length>4096)q.destroy()});q.on('end',()=>{if(q.method!=='POST'||q.headers.authorization!=='Bearer '+process.env.OTP_HTTP_TOKEN){s.writeHead(401).end();return}console.log('[OTP staging]',b);s.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({accepted:true}))})}).listen(8080)"]
