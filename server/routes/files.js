const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const db = require('../db');
const { authMiddleware } = require('../auth');

const router = express.Router();
router.use(authMiddleware);

const DATA_DIR = path.join(__dirname, '..', 'data', 'files');

// Configure multer for PDF uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.endsWith('.pdf')) {
      cb(null, true);
    } else {
      cb(new Error('只支持 PDF 文件'));
    }
  },
});

// GET /api/files — list user's files
router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM files WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
  res.json({ files: rows });
});

// POST /api/files/upload — upload a PDF
router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '请选择文件' });

  const { fileId, fileName } = req.body;
  if (!fileId) return res.status(400).json({ error: '缺少 fileId' });

  const name = fileName || req.file.originalname;
  const userDir = path.join(DATA_DIR, req.user.id, fileId);
  fs.mkdirSync(userDir, { recursive: true });

  const filePath = path.join(userDir, name);
  fs.writeFileSync(filePath, req.file.buffer);

  // Upsert record
  const existing = db.prepare('SELECT id FROM files WHERE user_id = ? AND file_id = ?').get(req.user.id, fileId);
  if (existing) {
    db.prepare('UPDATE files SET file_name = ?, file_size = ?, created_at = datetime(\'now\') WHERE id = ?')
      .run(name, req.file.size, existing.id);
  } else {
    db.prepare('INSERT INTO files (id, user_id, file_id, file_name, file_size) VALUES (?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), req.user.id, fileId, name, req.file.size);
  }

  res.json({ ok: true, path: `${req.user.id}/${fileId}/${name}` });
});

// GET /api/files/:fileId/:fileName — download a PDF
router.get('/:fileId/:fileName', (req, res) => {
  const { fileId, fileName } = req.params;
  const filePath = path.join(DATA_DIR, req.user.id, fileId, fileName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: '文件不存在' });
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(fileName)}"`);
  fs.createReadStream(filePath).pipe(res);
});

// DELETE /api/files/:fileId/:fileName — delete a PDF
router.delete('/:fileId/:fileName', (req, res) => {
  const { fileId, fileName } = req.params;
  const userDir = path.join(DATA_DIR, req.user.id, fileId);
  const filePath = path.join(userDir, fileName);

  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

  // Remove empty directory
  try {
    const remaining = fs.readdirSync(userDir);
    if (remaining.length === 0) fs.rmdirSync(userDir);
  } catch { /* ignore */ }

  db.prepare('DELETE FROM files WHERE user_id = ? AND file_id = ? AND file_name = ?')
    .run(req.user.id, fileId, fileName);

  res.json({ ok: true });
});

module.exports = router;
