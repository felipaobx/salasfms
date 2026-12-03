const { readCollection, writeCollection, withDatabase } = require('./_database');
const { requireAdmin } = require('./_auth');
const { hashPassword } = require('./_password');
const { randomUUID } = require('node:crypto');
const { text } = require('./_validation');


async function readUsers() { return readCollection('users'); }
async function writeUsers(data) { return writeCollection('users', data); }

module.exports = withDatabase(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const method = req.method;
  if (!await requireAdmin(req, res)) return;

  if (method === 'GET') {
    const users = await readUsers();
    return res.status(200).json({ ok: true, data: users.map(({ password, ...user }) => user) });
  }

  if (method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }

    const { id, name, login, ra, password } = body || {};
    if (!text(name, 120) || !text(login, 120) || (ra && !text(ra, 30))) {
      return res.status(400).json({ ok: false, error: 'Nome e login são obrigatórios.' });
    }

    const users = await readUsers();
    const index = users.findIndex(u => String(u.id) === String(id));
    const role = body?.role || (index >= 0 ? users[index].role || 'admin' : 'operator');
    if (!['admin', 'operator'].includes(role)) return res.status(400).json({ ok: false, error: 'Perfil de acesso inválido.' });
    if (index >= 0 && users[index].role !== 'operator' && role !== 'admin' && users.filter(user => user.role !== 'operator').length === 1) return res.status(409).json({ ok: false, error: 'Mantenha pelo menos um administrador no sistema.' });
    if (users.some((user, i) => i !== index && String(user.login).trim().toLocaleLowerCase('pt-BR') === login.trim().toLocaleLowerCase('pt-BR'))) {
      return res.status(409).json({ ok: false, error: 'Este login já está cadastrado.' });
    }
    if (ra && users.some((user, i) => i !== index && String(user.ra || '').trim().toLocaleLowerCase('pt-BR') === ra.trim().toLocaleLowerCase('pt-BR'))) {
      return res.status(409).json({ ok: false, error: 'Este RA já está cadastrado.' });
    }
    if (password !== undefined && password !== '' && (typeof password !== 'string' || password.length < 3 || password.length > 200)) {
      return res.status(400).json({ ok: false, error: 'A senha deve ter entre 3 e 200 caracteres.' });
    }

    const userData = {
      id: index >= 0 ? users[index].id : randomUUID(),
      name: String(name).trim(),
      login: String(login).trim(),
      ra: String(ra || '').trim(),
      role,
      password: password ? hashPassword(String(password)) : (index >= 0 ? users[index].password : ''),
      updatedAt: new Date().toISOString()
    };

    if (!userData.password) return res.status(400).json({ ok: false, error: 'A senha é obrigatória para novos usuários.' });

    if (index >= 0) users[index] = userData;
    else users.push(userData);

    if (!await writeUsers(users)) return res.status(500).json({ ok: false, error: 'Não foi possível salvar o usuário no banco online.' });
    const { password: omittedPassword, ...safeUser } = userData;
    return res.status(200).json({ ok: true, data: safeUser });
  }

  if (method === 'DELETE') {
    const id = req.query?.id || (typeof req.body === 'object' ? req.body.id : null);
    if (!id) return res.status(400).json({ ok: false, error: 'ID não fornecido.' });

    let users = await readUsers();
    if (!users.some(user => String(user.id) === String(id))) return res.status(404).json({ ok: false, error: 'Usuário não encontrado.' });
    const removed = users.find(user => String(user.id) === String(id));
    if (removed.role !== 'operator' && users.filter(user => user.role !== 'operator').length === 1) return res.status(409).json({ ok: false, error: 'Não é possível remover o último administrador.' });
    users = users.filter(u => String(u.id) !== String(id));
    if (!await writeUsers(users)) return res.status(500).json({ ok: false, error: 'Não foi possível remover o usuário do banco online.' });

    return res.status(200).json({ ok: true, message: 'Usuário removido.' });
  }

  return res.status(405).json({ ok: false, error: 'Método não permitido.' });
});
