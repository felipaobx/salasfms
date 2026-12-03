function connectionUri() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI não configurada');
  if (!uri.includes('<db_password>')) return uri;
  const password = process.env.MONGODB_PASSWORD;
  if (!password || password === 'COLE_SUA_SENHA_AQUI') throw new Error('Preencha a senha no arquivo privado .env.mongodb.local.');
  return uri.replace('<db_password>', encodeURIComponent(password));
}
module.exports = { connectionUri };
