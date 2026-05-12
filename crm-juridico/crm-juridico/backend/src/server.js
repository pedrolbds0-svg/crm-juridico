const express = require('express');
const cors = require('cors');
const Database = require('better-sqlite3');
const axios = require('axios');
const cheerio = require('cheerio');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;

// Banco de dados SQLite
const db = new Database(path.join(__dirname, '../crm.db'));

// Criar tabelas se não existirem
db.exec(`
  CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT,
    phone TEXT NOT NULL,
    process_number TEXT,
    status TEXT DEFAULT 'novo',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS timeline (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contact_id TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (contact_id) REFERENCES contacts(id)
  );
`);

app.use(cors());
app.use(express.json());

// ─── ROTAS DE CONTATOS ───────────────────────────────

// Listar todos os contatos
app.get('/api/contacts', (req, res) => {
  const { status, search } = req.query;
  let query = 'SELECT * FROM contacts WHERE 1=1';
  const params = [];

  if (status) {
    query += ' AND status = ?';
    params.push(status);
  }
  if (search) {
    query += ' AND (name LIKE ? OR process_number LIKE ? OR role LIKE ?)';
    const s = `%${search}%`;
    params.push(s, s, s);
  }

  query += ' ORDER BY created_at DESC';
  const contacts = db.prepare(query).all(...params);

  // Buscar timeline de cada contato
  const result = contacts.map(c => ({
    ...c,
    timeline: db.prepare('SELECT * FROM timeline WHERE contact_id = ? ORDER BY created_at ASC').all(c.id)
  }));

  res.json(result);
});

// Criar contato
app.post('/api/contacts', (req, res) => {
  const { id, name, role, phone, process_number, status, notes } = req.body;
  const contactId = id || Math.random().toString(36).slice(2, 9);

  db.prepare(`
    INSERT INTO contacts (id, name, role, phone, process_number, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(contactId, name, role || 'Contato', phone, process_number || '', status || 'novo', notes || '');

  db.prepare(`
    INSERT INTO timeline (contact_id, text) VALUES (?, ?)
  `).run(contactId, 'Contato adicionado ao CRM');

  res.json({ success: true, id: contactId });
});

// Atualizar contato
app.put('/api/contacts/:id', (req, res) => {
  const { name, role, phone, process_number, status, notes } = req.body;
  const { id } = req.params;

  db.prepare(`
    UPDATE contacts SET name=?, role=?, phone=?, process_number=?, status=?, notes=?, updated_at=datetime('now')
    WHERE id=?
  `).run(name, role, phone, process_number, status, notes, id);

  res.json({ success: true });
});

// Atualizar status + registrar no histórico
app.patch('/api/contacts/:id/status', (req, res) => {
  const { status } = req.body;
  const { id } = req.params;
  const labels = { novo: 'Novo', contatado: 'Contatado', negociando: 'Negociando', concluido: 'Concluído' };

  db.prepare(`UPDATE contacts SET status=?, updated_at=datetime('now') WHERE id=?`).run(status, id);
  db.prepare(`INSERT INTO timeline (contact_id, text) VALUES (?, ?)`).run(id, `Status alterado para "${labels[status]}"`);

  res.json({ success: true });
});

// Salvar nota + histórico
app.patch('/api/contacts/:id/notes', (req, res) => {
  const { notes } = req.body;
  const { id } = req.params;

  db.prepare(`UPDATE contacts SET notes=?, updated_at=datetime('now') WHERE id=?`).run(notes, id);
  db.prepare(`INSERT INTO timeline (contact_id, text) VALUES (?, ?)`).run(id, 'Nota atualizada');

  res.json({ success: true });
});

// Deletar contato
app.delete('/api/contacts/:id', (req, res) => {
  db.prepare('DELETE FROM timeline WHERE contact_id=?').run(req.params.id);
  db.prepare('DELETE FROM contacts WHERE id=?').run(req.params.id);
  res.json({ success: true });
});

// ─── ROTA DE EXTRAÇÃO ───────────────────────────────

app.post('/api/extract', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL é obrigatória' });

  try {
    const domain = new URL(url).hostname.replace('www.', '');

    // Headers para simular um navegador real
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'pt-BR,pt;q=0.9',
    };

    const response = await axios.get(url, { headers, timeout: 15000 });
    const $ = cheerio.load(response.data);
    const contacts = [];

    // ── Jusbrasil ──
    if (domain.includes('jusbrasil')) {
      // Partes do processo
      $('[data-testid="party"], .party, .PoloAtivo, .PoloPassivo, [class*="party"]').each((i, el) => {
        const text = $(el).text().trim();
        const phoneMatch = text.match(/\(?\d{2}\)?\s?\d{4,5}[-\s]?\d{4}/);
        if (phoneMatch) {
          contacts.push({
            name: text.split('\n')[0].trim().substring(0, 60),
            role: 'Parte do processo',
            phone: phoneMatch[0].replace(/\D/g, ''),
            process_number: extractProcessNumber($('body').text())
          });
        }
      });

      // Advogados
      $('[class*="lawyer"], [class*="advogado"], [class*="attorney"]').each((i, el) => {
        const text = $(el).text().trim();
        const phoneMatch = text.match(/\(?\d{2}\)?\s?\d{4,5}[-\s]?\d{4}/);
        const oabMatch = text.match(/OAB[\/\s]?\w{2}?\s?[\d]+/i);
        if (text.length > 3) {
          contacts.push({
            name: text.split('\n')[0].trim().substring(0, 60),
            role: oabMatch ? `Advogado (${oabMatch[0]})` : 'Advogado',
            phone: phoneMatch ? phoneMatch[0].replace(/\D/g, '') : '',
            process_number: extractProcessNumber($('body').text())
          });
        }
      });
    }

    // ── Tribunais (TJCE, TJSP etc.) ──
    if (domain.includes('tj') || domain.includes('jus.br') || domain.includes('trt')) {
      const bodyText = $('body').text();
      const processNum = extractProcessNumber(bodyText);

      // Busca telefones no HTML todo
      const allPhones = bodyText.match(/\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/g) || [];
      const uniquePhones = [...new Set(allPhones.map(p => p.replace(/\D/g, '')))];

      // Busca nomes próximos a "advogado", "parte", "autor", "réu"
      const namePatterns = [
        /(?:Advogado|Advogada|Adv\.?)[:\s]+([A-ZÀ-Ú][a-zà-ú]+(?: [A-ZÀ-Ú][a-zà-ú]+)+)/gi,
        /(?:Autor|Autora|Requerente)[:\s]+([A-ZÀ-Ú][a-zà-ú]+(?: [A-ZÀ-Ú][a-zà-ú]+)+)/gi,
        /(?:Réu|Ré|Requerido)[:\s]+([A-ZÀ-Ú][a-zà-ú]+(?: [A-ZÀ-Ú][a-zà-ú]+)+)/gi,
      ];

      const roleMap = { 'Advogado': 'Advogado', 'Advogada': 'Advogada', 'Adv': 'Advogado', 'Autor': 'Parte Autora', 'Autora': 'Parte Autora', 'Requerente': 'Parte Autora', 'Réu': 'Parte Ré', 'Ré': 'Parte Ré', 'Requerido': 'Parte Ré' };

      namePatterns.forEach((pattern, idx) => {
        let match;
        while ((match = pattern.exec(bodyText)) !== null) {
          const roleKey = Object.keys(roleMap).find(k => match[0].toLowerCase().startsWith(k.toLowerCase()));
          contacts.push({
            name: match[1].trim(),
            role: roleKey ? roleMap[roleKey] : 'Participante',
            phone: uniquePhones[contacts.length] || '',
            process_number: processNum
          });
        }
      });

      // Se não achou nomes mas achou telefones, retorna os telefones com info básica
      if (contacts.length === 0 && uniquePhones.length > 0) {
        uniquePhones.slice(0, 5).forEach((phone, i) => {
          contacts.push({
            name: `Contato ${i + 1} do processo`,
            role: 'Participante',
            phone,
            process_number: processNum
          });
        });
      }
    }

    // Remove duplicatas e contatos sem nome ou telefone válido
    const filtered = contacts
      .filter(c => c.name && c.name.length > 2)
      .filter((c, i, arr) => arr.findIndex(x => x.name === c.name) === i)
      .slice(0, 10);

    if (filtered.length === 0) {
      return res.json({
        success: true,
        contacts: [],
        message: 'Nenhum contato encontrado. O site pode exigir login ou bloquear acesso automático.',
        process_number: extractProcessNumber($('body').text()),
        domain
      });
    }

    res.json({ success: true, contacts: filtered, domain, process_number: filtered[0]?.process_number });

  } catch (error) {
    console.error('Erro na extração:', error.message);
    res.status(500).json({
      error: 'Não foi possível acessar o link.',
      detail: error.message
    });
  }
});

function extractProcessNumber(text) {
  const match = text.match(/\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/);
  return match ? match[0] : '';
}

// ─── MÉTRICAS ───────────────────────────────────────

app.get('/api/metrics', (req, res) => {
  const total = db.prepare('SELECT COUNT(*) as n FROM contacts').get().n;
  const novo = db.prepare("SELECT COUNT(*) as n FROM contacts WHERE status='novo'").get().n;
  const negociando = db.prepare("SELECT COUNT(*) as n FROM contacts WHERE status='negociando'").get().n;
  const concluido = db.prepare("SELECT COUNT(*) as n FROM contacts WHERE status='concluido'").get().n;
  res.json({ total, novo, negociando, concluido });
});

app.listen(PORT, () => console.log(`✅ API rodando na porta ${PORT}`));
