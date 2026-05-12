# CRM Jurídico — Tutorial de publicação

## O que você vai publicar

| Parte | Onde | O que faz |
|---|---|---|
| `frontend/` | **Vercel** (grátis) | A tela do CRM que você usa |
| `backend/` | **Railway** (grátis até 5$/mês) | A API que extrai processos e salva contatos |

---

## PASSO 1 — Instalar o Git (se ainda não tiver)

1. Acesse https://git-scm.com/downloads
2. Baixe e instale para Windows
3. Abra o **Git Bash** (aparece no menu iniciar)

---

## PASSO 2 — Criar conta no GitHub

1. Acesse https://github.com e clique em **Sign up**
2. Crie uma conta gratuita

---

## PASSO 3 — Subir os arquivos para o GitHub

Abra o **Git Bash** na pasta `crm-juridico` e execute:

```bash
git init
git add .
git commit -m "primeiro commit CRM jurídico"
```

Depois, no GitHub:
1. Clique em **New repository**
2. Nome: `crm-juridico`
3. Clique em **Create repository**
4. Copie os dois comandos que aparecem (git remote add + git push)
5. Cole no Git Bash e aperte Enter

---

## PASSO 4 — Publicar o BACKEND no Railway

1. Acesse https://railway.app e crie conta (pode usar o GitHub)
2. Clique em **New Project → Deploy from GitHub repo**
3. Selecione o repositório `crm-juridico`
4. Configure:
   - **Root directory:** `backend`
   - **Start command:** `npm start`
5. Clique em **Deploy**
6. Após publicar, vá em **Settings → Networking → Generate Domain**
7. **Copie a URL** gerada (ex: `https://crm-juridico-production.up.railway.app`)

---

## PASSO 5 — Atualizar a URL no frontend

Abra o arquivo `frontend/index.html` e encontre esta linha:

```javascript
: 'https://SEU-BACKEND.up.railway.app'; // ← altere aqui após o deploy
```

Troque `SEU-BACKEND.up.railway.app` pela URL que você copiou no passo 4.

Salve o arquivo, e suba a alteração:

```bash
git add .
git commit -m "configura URL do backend"
git push
```

---

## PASSO 6 — Publicar o FRONTEND no Vercel

1. Acesse https://vercel.com e crie conta (pode usar o GitHub)
2. Clique em **Add New → Project**
3. Selecione o repositório `crm-juridico`
4. Configure:
   - **Root directory:** `frontend`
   - Deixe o resto como está
5. Clique em **Deploy**
6. Após publicar, a Vercel te dá uma URL como `crm-juridico.vercel.app`

**Pronto! Seu CRM está no ar.**

---

## PASSO 7 — Usar o sistema

1. Abra a URL da Vercel no navegador
2. Na aba **Extrator**, cole o link de um processo
3. Os contatos aparecem para importar ao CRM
4. Na aba **Pipeline**, veja todos organizados por status
5. No botão **WhatsApp**, o número abre direto no app

---

## Dúvidas comuns

**O extrator não achou contatos?**
Sites como Jusbrasil e TJs às vezes exigem login ou bloqueiam acesso externo.
Nesses casos, adicione os contatos manualmente pela aba Extrator.

**Como acessar pelo celular?**
A mesma URL da Vercel funciona no celular — é responsivo.

**Os dados somem após reiniciar?**
O Railway pode reiniciar o servidor e apagar o banco SQLite no plano gratuito.
Para produção, recomendamos migrar para o **Supabase** (PostgreSQL gratuito).
Posso fazer essa migração para você se quiser.

---

## Estrutura dos arquivos

```
crm-juridico/
├── frontend/
│   ├── index.html      ← tela completa do CRM
│   └── vercel.json     ← configuração da Vercel
└── backend/
    ├── src/
    │   └── server.js   ← API Node.js (extração + banco)
    ├── package.json
    └── railway.toml    ← configuração do Railway
```
