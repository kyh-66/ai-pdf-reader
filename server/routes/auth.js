const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../db');
const { signToken, authMiddleware } = require('../auth');

const router = express.Router();

// POST /api/auth/register
router.post('/register', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: '请填写邮箱和密码' });
  if (password.length < 6) return res.status(400).json({ error: '密码至少 6 位' });

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return res.status(409).json({ error: '该邮箱已注册' });

  const id = crypto.randomUUID();
  const hash = bcrypt.hashSync(password, 10);
  db.prepare('INSERT INTO users (id, email, password) VALUES (?, ?, ?)').run(id, email, hash);

  const user = { id, email };
  const token = signToken(user);
  res.json({ token, user });
});

// POST /api/auth/login
router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: '请填写邮箱和密码' });

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!row) return res.status(401).json({ error: '邮箱或密码错误' });

  const ok = bcrypt.compareSync(password, row.password);
  if (!ok) return res.status(401).json({ error: '邮箱或密码错误' });

  const user = { id: row.id, email: row.email };
  const token = signToken(user);
  res.json({ token, user });
});

// GET /api/auth/me
router.get('/me', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT id, email, created_at FROM users WHERE id = ?').get(req.user.id);
  if (!row) return res.status(404).json({ error: '用户不存在' });
  res.json({ user: row });
});

module.exports = router;
