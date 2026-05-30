# MedBot — AI Medicine Information Chatbot

A responsible AI chatbot for pharmaceutical companies. Answers product-related queries from a CSV catalog using RAG, with strict medical safety guardrails.

## Stack
- **Backend**: FastAPI + Anthropic Claude API (RAG over CSV)
- **Frontend**: React + Vite

## Project Structure

```
medchat/
├── backend/
│   ├── main.py            # FastAPI + RAG chat engine
│   ├── medicines.csv      # Product catalog (replace with your data)
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── main.jsx
        └── App.jsx        # Chat UI + Product browser
```

## Setup

### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# Edit .env → set ANTHROPIC_API_KEY=your_key_here

uvicorn main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
# Opens at http://localhost:3000
```

## Adding Your Own Product Data

Replace `medicines.csv` with your catalog. Required columns:

| Column | Description |
|--------|-------------|
| product_id | Unique ID |
| product_name | Brand name |
| generic_name | Generic/INN name |
| category | Drug class |
| dosage_forms | Tablet, Syrup, etc. |
| strength | e.g. 500mg |
| indications | What it treats |
| contraindications | When NOT to use |
| side_effects | Known adverse effects |
| storage | Storage conditions |
| manufacturer | Company name |
| price_inr | Price in INR |
| prescription_required | Yes / No |
| warnings | Safety warnings |

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/chat` | RAG chatbot with safety guardrails |
| GET  | `/products` | List/search all products |
| GET  | `/products/{id}` | Get single product details |
| GET  | `/categories` | List all categories |
| GET  | `/health` | Health check |

## Safety Features

- **Emergency detection**: Overdose/emergency keywords trigger immediate emergency number response
- **Medical disclaimer**: Appended to every clinical response via system prompt
- **No diagnosis**: Model is instructed to never diagnose conditions
- **Prescription gate**: Always flags Rx-only medicines
- **Catalog-only answers**: Model will not hallucinate products outside the CSV
- **User type context**: Patient / Pharmacist / Doctor mode adjusts technical depth

## Upgrading RAG to Vector Search

The `search_medicines()` function in `main.py` uses keyword scoring. To upgrade:

1. Install: `pip install chromadb sentence-transformers`
2. Embed all rows on startup using a sentence transformer
3. Replace `search_medicines()` with a cosine similarity search over embeddings

This gives semantic search (e.g. "painkiller" → finds Paracetamol, Ibuprofen).

## Known Limitations
- Keyword-based retrieval (not semantic) — upgrade to vector DB for production
- No auth layer — add API key or session middleware before deployment
- English only — add language detection for regional languages
- Single CSV — extend to a proper database for large catalogs
