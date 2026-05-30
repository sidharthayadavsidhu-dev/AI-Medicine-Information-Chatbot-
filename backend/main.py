from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import anthropic
import csv
import json
import os
import re
from pathlib import Path
from typing import Optional

app = FastAPI(title="MedChat AI — Medicine Information Chatbot")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

client = anthropic.Anthropic()

# ──────────────────────────────────────────────
# Data Layer — CSV-based RAG
# ──────────────────────────────────────────────

MEDICINE_DB: list[dict] = []

def load_csv(path: str = "medicines.csv"):
    global MEDICINE_DB
    with open(path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        MEDICINE_DB = [row for row in reader]
    print(f"[MedChat] Loaded {len(MEDICINE_DB)} products.")

def search_medicines(query: str, top_k: int = 4) -> list[dict]:
    """Keyword-based retrieval (drop-in for vector search)."""
    query_lower = query.lower()
    scored = []
    keywords = re.split(r"\W+", query_lower)
    for med in MEDICINE_DB:
        score = 0
        text_blob = " ".join(med.values()).lower()
        for kw in keywords:
            if len(kw) < 3:
                continue
            if kw in med.get("product_name", "").lower():
                score += 5
            elif kw in med.get("generic_name", "").lower():
                score += 4
            elif kw in med.get("indications", "").lower():
                score += 3
            elif kw in text_blob:
                score += 1
        if score > 0:
            scored.append((score, med))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [m for _, m in scored[:top_k]]

def format_context(meds: list[dict]) -> str:
    if not meds:
        return "No matching products found in the database."
    lines = []
    for m in meds:
        lines.append(f"""
PRODUCT: {m['product_name']} (ID: {m['product_id']})
Generic Name: {m['generic_name']}
Category: {m['category']}
Strength: {m['strength']}
Dosage Forms: {m['dosage_forms']}
Indications: {m['indications']}
Contraindications: {m['contraindications']}
Side Effects: {m['side_effects']}
Storage: {m['storage']}
Manufacturer: {m['manufacturer']}
Price (INR): ₹{m['price_inr']}
Prescription Required: {m['prescription_required']}
Warnings: {m['warnings']}
""".strip())
    return "\n\n---\n\n".join(lines)

# ──────────────────────────────────────────────
# System Prompt
# ──────────────────────────────────────────────

SYSTEM_PROMPT = """You are MedBot, a responsible AI medicine information assistant for a pharmaceutical company. You answer questions strictly based on the company's product catalog.

CORE RESPONSIBILITIES:
- Answer product-related questions (dosage, indications, side effects, storage, pricing, availability, prescription status) using ONLY the provided product context.
- Always include a medical disclaimer when giving any clinical information.
- Never diagnose conditions or recommend a specific medicine for a patient's symptoms.
- Never suggest replacing a doctor's advice.
- If a question is outside the product catalog, say so clearly and direct them to a healthcare professional.

DISCLAIMER TO INCLUDE (always, when discussing clinical data):
⚠️ Medical Disclaimer: This information is for educational purposes only and relates to our product catalog. It does not constitute medical advice. Always consult a qualified healthcare professional or licensed pharmacist before starting, stopping, or changing any medication.

SAFETY RULES:
1. If someone describes an emergency or overdose → immediately say "CALL EMERGENCY SERVICES / POISON CONTROL (India: 1800-11-6117)" before anything else.
2. If someone asks for a diagnosis → decline and recommend a doctor.
3. If product is not in the catalog → say "This product is not in our catalog. Please contact our medical team or a pharmacist."
4. Never mention competitor products.
5. Prescription medicines: always note that a valid prescription is required.
6. Be factual, calm, and clear. Avoid alarming language unless warranted.

FORMAT:
- Use clear headings for multi-part answers.
- Keep answers concise but complete.
- For pharmacists/professionals: you may provide more technical detail if the user self-identifies as one.
"""

# ──────────────────────────────────────────────
# Request/Response Models
# ──────────────────────────────────────────────

class ChatMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str

class ChatRequest(BaseModel):
    message: str
    history: list[ChatMessage] = []
    user_type: str = "patient"  # patient | pharmacist | doctor

class ProductsResponse(BaseModel):
    products: list[dict]

# ──────────────────────────────────────────────
# Endpoints
# ──────────────────────────────────────────────

@app.on_event("startup")
async def startup():
    csv_path = Path("medicines.csv")
    if csv_path.exists():
        load_csv(str(csv_path))
    else:
        print("[MedChat] WARNING: medicines.csv not found. RAG will return empty context.")


@app.post("/chat")
async def chat(req: ChatRequest):
    """Main RAG chat endpoint with safety guardrails."""
    if not req.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    # Emergency keyword detection — hard-coded safety net
    emergency_keywords = ["overdose", "suicide", "poisoning", "unconscious", "stopped breathing", "heart attack", "can't breathe"]
    if any(kw in req.message.lower() for kw in emergency_keywords):
        return {
            "reply": "🚨 **EMERGENCY DETECTED**\n\nIf this is a medical emergency or suspected overdose, **call emergency services immediately**:\n- **Emergency**: 112\n- **Poison Control (India)**: 1800-11-6117\n- **AIIMS Poison Centre**: 011-26593677\n\nDo not delay — please contact emergency services now.",
            "sources": [],
            "disclaimer_shown": True,
            "is_emergency": True,
        }

    # RAG: retrieve relevant products
    retrieved = search_medicines(req.message)
    context = format_context(retrieved)

    # Build user type context
    user_context = {
        "patient": "The user is a patient or caregiver. Use plain, clear language.",
        "pharmacist": "The user is a licensed pharmacist. You may use clinical and technical terminology.",
        "doctor": "The user is a medical professional. You may provide full clinical detail.",
    }.get(req.user_type, "The user is a general member of the public.")

    # Build messages
    messages = []

    # Inject history (max last 10 turns)
    for h in req.history[-10:]:
        messages.append({"role": h.role, "content": h.content})

    # Current user message with RAG context
    user_msg = f"""User Type: {req.user_type}. {user_context}

PRODUCT CATALOG CONTEXT (use this to answer):
{context}

USER QUESTION:
{req.message}"""

    messages.append({"role": "user", "content": user_msg})

    try:
        response = client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=1000,
            system=SYSTEM_PROMPT,
            messages=messages,
        )
        reply = response.content[0].text.strip()
        sources = [{"id": m["product_id"], "name": m["product_name"]} for m in retrieved]
        return {
            "reply": reply,
            "sources": sources,
            "disclaimer_shown": True,
            "is_emergency": False,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/products")
async def list_products(search: Optional[str] = None):
    """List all products, optionally filtered by search."""
    if search:
        results = search_medicines(search, top_k=20)
    else:
        results = MEDICINE_DB
    # Return only safe display fields
    safe_fields = ["product_id", "product_name", "generic_name", "category", "strength", "dosage_forms", "price_inr", "prescription_required", "manufacturer"]
    return {"products": [{k: m[k] for k in safe_fields if k in m} for m in results]}


@app.get("/products/{product_id}")
async def get_product(product_id: str):
    for m in MEDICINE_DB:
        if m["product_id"].lower() == product_id.lower():
            return m
    raise HTTPException(status_code=404, detail="Product not found.")


@app.get("/categories")
async def get_categories():
    cats = sorted(set(m["category"] for m in MEDICINE_DB))
    return {"categories": cats}


@app.get("/health")
async def health():
    return {"status": "ok", "products_loaded": len(MEDICINE_DB)}
