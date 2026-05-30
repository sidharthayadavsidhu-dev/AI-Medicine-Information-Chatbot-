import { useState, useRef, useEffect, useCallback } from "react";

const API = "http://localhost:8000";

const SUGGESTED_QUESTIONS = [
  "What is Paracetamol 500mg used for?",
  "What are the side effects of Metformin?",
  "Does Amoxicillin require a prescription?",
  "How should Atorvastatin be stored?",
  "What is the price of Omeprazole?",
  "Can Ibuprofen be taken on an empty stomach?",
];

const USER_TYPES = [
  { id: "patient", label: "Patient / Caregiver", icon: "🧑" },
  { id: "pharmacist", label: "Pharmacist", icon: "💊" },
  { id: "doctor", label: "Doctor / Professional", icon: "🩺" },
];

function TypingIndicator() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "12px 16px" }}>
      {[0, 1, 2].map(i => (
        <span key={i} style={{
          width: 8, height: 8, borderRadius: "50%", background: "#0ea5e9",
          animation: "bounce 1.2s infinite",
          animationDelay: `${i * 0.2}s`,
          display: "inline-block"
        }} />
      ))}
    </div>
  );
}

function SourcePill({ source }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      background: "#e0f2fe", color: "#0369a1", fontSize: 11,
      fontWeight: 700, padding: "3px 10px", borderRadius: 99,
      border: "1px solid #bae6fd"
    }}>
      💊 {source.name}
    </span>
  );
}

function Message({ msg }) {
  const isUser = msg.role === "user";
  const isEmergency = msg.is_emergency;
  return (
    <div style={{
      display: "flex",
      flexDirection: isUser ? "row-reverse" : "row",
      gap: 10, marginBottom: 18, alignItems: "flex-start"
    }}>
      <div style={{
        width: 34, height: 34, borderRadius: "50%", flexShrink: 0,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 16,
        background: isUser ? "#0ea5e9" : isEmergency ? "#ef4444" : "#f0fdf4",
        border: isUser ? "none" : `2px solid ${isEmergency ? "#fca5a5" : "#bbf7d0"}`,
      }}>
        {isUser ? "👤" : isEmergency ? "🚨" : "🤖"}
      </div>

      <div style={{ maxWidth: "75%", display: "flex", flexDirection: "column", gap: 6, alignItems: isUser ? "flex-end" : "flex-start" }}>
        <div style={{
          background: isUser ? "#0ea5e9" : isEmergency ? "#fef2f2" : "#fff",
          color: isUser ? "#fff" : "#1e293b",
          padding: "12px 16px",
          borderRadius: isUser ? "18px 18px 4px 18px" : "18px 18px 18px 4px",
          fontSize: 14, lineHeight: 1.75,
          boxShadow: "0 1px 4px #0001",
          border: isEmergency ? "1.5px solid #fca5a5" : isUser ? "none" : "1px solid #f1f5f9",
          whiteSpace: "pre-wrap",
        }}>
          {msg.content}
        </div>
        {msg.sources?.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
            <span style={{ fontSize: 11, color: "#94a3b8", marginRight: 2 }}>Sources:</span>
            {msg.sources.map(s => <SourcePill key={s.id} source={s} />)}
          </div>
        )}
        <span style={{ fontSize: 11, color: "#94a3b8" }}>
          {new Date(msg.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </span>
      </div>
    </div>
  );
}

function ProductCard({ p }) {
  return (
    <div style={{
      background: "#fff", borderRadius: 12, border: "1px solid #e2e8f0",
      padding: "14px 16px", cursor: "pointer",
      transition: "box-shadow 0.15s, border-color 0.15s",
    }}
      onMouseEnter={e => { e.currentTarget.style.boxShadow = "0 4px 16px #0ea5e920"; e.currentTarget.style.borderColor = "#0ea5e9"; }}
      onMouseLeave={e => { e.currentTarget.style.boxShadow = "none"; e.currentTarget.style.borderColor = "#e2e8f0"; }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13, color: "#0f172a" }}>{p.product_name}</div>
          <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>{p.generic_name}</div>
        </div>
        <span style={{
          fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 99,
          background: p.prescription_required === "Yes" ? "#fef3c7" : "#dcfce7",
          color: p.prescription_required === "Yes" ? "#92400e" : "#166534",
        }}>
          {p.prescription_required === "Yes" ? "Rx" : "OTC"}
        </span>
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 11, background: "#f1f5f9", color: "#475569", padding: "2px 8px", borderRadius: 99 }}>{p.category}</span>
        <span style={{ fontSize: 11, background: "#f1f5f9", color: "#475569", padding: "2px 8px", borderRadius: 99 }}>{p.strength}</span>
        <span style={{ fontSize: 11, background: "#eff6ff", color: "#1d4ed8", padding: "2px 8px", borderRadius: 99, fontWeight: 700 }}>₹{p.price_inr}</span>
      </div>
    </div>
  );
}

export default function App() {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content: "Hello! I'm MedBot, your medicine information assistant. I can answer questions about our product catalog — dosage, indications, side effects, storage, pricing, and more.\n\n⚠️ I provide product information only. For medical advice, always consult a qualified healthcare professional.",
      timestamp: Date.now(),
      sources: [],
      is_emergency: false,
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [userType, setUserType] = useState("patient");
  const [tab, setTab] = useState("chat"); // chat | products
  const [products, setProducts] = useState([]);
  const [productSearch, setProductSearch] = useState("");
  const [loadingProducts, setLoadingProducts] = useState(false);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const fetchProducts = useCallback(async (q = "") => {
    setLoadingProducts(true);
    try {
      const url = q ? `${API}/products?search=${encodeURIComponent(q)}` : `${API}/products`;
      const res = await fetch(url);
      const data = await res.json();
      setProducts(data.products || []);
    } catch {
      setProducts([]);
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "products") fetchProducts();
  }, [tab, fetchProducts]);

  const sendMessage = async (text) => {
    const msg = text || input.trim();
    if (!msg || loading) return;
    setInput("");

    const userMsg = { role: "user", content: msg, timestamp: Date.now() };
    const history = messages
      .filter(m => m.role === "user" || m.role === "assistant")
      .map(m => ({ role: m.role, content: m.content }));

    setMessages(prev => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await fetch(`${API}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg, history, user_type: userType }),
      });
      const data = await res.json();
      setMessages(prev => [...prev, {
        role: "assistant",
        content: data.reply,
        sources: data.sources || [],
        is_emergency: data.is_emergency || false,
        timestamp: Date.now(),
      }]);
    } catch (e) {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "⚠️ Connection error. Please check that the backend server is running at http://localhost:8000.",
        sources: [],
        is_emergency: false,
        timestamp: Date.now(),
      }]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  };

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div style={{
      height: "100vh", display: "flex", flexDirection: "column",
      background: "#f0f9ff",
      fontFamily: "'Nunito', system-ui, sans-serif",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800&family=Syne:wght@700;800&display=swap');
        @keyframes bounce { 0%,80%,100%{transform:translateY(0)} 40%{transform:translateY(-6px)} }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 99px; }
        textarea:focus, input:focus { outline: none; }
      `}</style>

      {/* Header */}
      <div style={{
        background: "#0ea5e9", color: "#fff",
        padding: "0 24px", height: 64,
        display: "flex", alignItems: "center", gap: 14,
        boxShadow: "0 2px 16px #0ea5e940",
        flexShrink: 0,
      }}>
        <div style={{
          width: 40, height: 40, borderRadius: 12,
          background: "#fff2", display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 20, fontWeight: 800
        }}>💊</div>
        <div>
          <div style={{ fontFamily: "'Syne', sans-serif", fontSize: 18, fontWeight: 800, letterSpacing: -0.3 }}>MedBot</div>
          <div style={{ fontSize: 11, opacity: 0.85, letterSpacing: 0.3 }}>Medicine Information Assistant</div>
        </div>

        {/* Tabs */}
        <div style={{ marginLeft: 24, display: "flex", gap: 4, background: "#fff2", borderRadius: 10, padding: 4 }}>
          {["chat", "products"].map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              padding: "6px 16px", borderRadius: 7, border: "none", cursor: "pointer",
              background: tab === t ? "#fff" : "transparent",
              color: tab === t ? "#0ea5e9" : "#fff",
              fontWeight: 700, fontSize: 13, fontFamily: "inherit",
              transition: "all 0.15s"
            }}>{t === "chat" ? "💬 Chat" : "📋 Products"}</button>
          ))}
        </div>

        {/* User Type */}
        <div style={{ marginLeft: "auto", display: "flex", gap: 4, background: "#fff2", borderRadius: 10, padding: 4 }}>
          {USER_TYPES.map(u => (
            <button key={u.id} onClick={() => setUserType(u.id)} style={{
              padding: "5px 12px", borderRadius: 7, border: "none", cursor: "pointer",
              background: userType === u.id ? "#fff" : "transparent",
              color: userType === u.id ? "#0ea5e9" : "#ffffffbb",
              fontWeight: 700, fontSize: 12, fontFamily: "inherit",
              transition: "all 0.15s"
            }}>{u.icon} {u.label}</button>
          ))}
        </div>
      </div>

      {/* Disclaimer Banner */}
      <div style={{
        background: "#fff7ed", borderBottom: "1px solid #fed7aa",
        padding: "8px 24px", display: "flex", alignItems: "center", gap: 8,
        fontSize: 12, color: "#9a3412", flexShrink: 0,
      }}>
        <span>⚕️</span>
        <span><strong>Medical Disclaimer:</strong> This chatbot provides product information only. It does not offer medical advice, diagnosis, or treatment. Always consult a qualified healthcare professional before making any medical decisions.</span>
      </div>

      {/* Main Content */}
      <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>

        {/* CHAT TAB */}
        {tab === "chat" && (
          <>
            <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px" }}>
              {messages.map((m, i) => <Message key={i} msg={m} />)}
              {loading && (
                <div style={{ display: "flex", gap: 10, marginBottom: 18, alignItems: "flex-start" }}>
                  <div style={{ width: 34, height: 34, borderRadius: "50%", background: "#f0fdf4", border: "2px solid #bbf7d0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>🤖</div>
                  <div style={{ background: "#fff", borderRadius: "18px 18px 18px 4px", boxShadow: "0 1px 4px #0001", border: "1px solid #f1f5f9" }}>
                    <TypingIndicator />
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Suggested Questions */}
            {messages.length <= 1 && (
              <div style={{ padding: "0 24px 12px", display: "flex", flexWrap: "wrap", gap: 6 }}>
                {SUGGESTED_QUESTIONS.map((q, i) => (
                  <button key={i} onClick={() => sendMessage(q)} style={{
                    background: "#fff", border: "1.5px solid #bae6fd", borderRadius: 99,
                    padding: "6px 14px", fontSize: 12, color: "#0369a1", fontWeight: 600,
                    cursor: "pointer", fontFamily: "inherit",
                    transition: "all 0.15s",
                  }}
                    onMouseEnter={e => { e.currentTarget.style.background = "#e0f2fe"; }}
                    onMouseLeave={e => { e.currentTarget.style.background = "#fff"; }}
                  >{q}</button>
                ))}
              </div>
            )}

            {/* Input */}
            <div style={{
              padding: "12px 24px 20px", background: "#fff",
              borderTop: "1px solid #e2e8f0", flexShrink: 0,
              display: "flex", gap: 10, alignItems: "flex-end"
            }}>
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKey}
                placeholder="Ask about a medicine — dosage, side effects, price, storage..."
                rows={2}
                style={{
                  flex: 1, padding: "10px 14px", borderRadius: 12,
                  border: "1.5px solid #e2e8f0", fontSize: 14, lineHeight: 1.6,
                  fontFamily: "inherit", resize: "none", color: "#1e293b",
                  background: "#f8fafc", transition: "border-color 0.15s",
                }}
                onFocus={e => e.target.style.borderColor = "#0ea5e9"}
                onBlur={e => e.target.style.borderColor = "#e2e8f0"}
              />
              <button onClick={() => sendMessage()} disabled={loading || !input.trim()} style={{
                background: loading || !input.trim() ? "#94a3b8" : "#0ea5e9",
                color: "#fff", border: "none", borderRadius: 12,
                width: 48, height: 48, fontSize: 20, cursor: loading || !input.trim() ? "not-allowed" : "pointer",
                display: "flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0, transition: "background 0.15s",
                boxShadow: loading || !input.trim() ? "none" : "0 4px 12px #0ea5e940"
              }}>➤</button>
            </div>
          </>
        )}

        {/* PRODUCTS TAB */}
        {tab === "products" && (
          <div style={{ flex: 1, overflowY: "auto", padding: 24 }}>
            <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
              <input
                value={productSearch}
                onChange={e => setProductSearch(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") fetchProducts(productSearch); }}
                placeholder="Search medicines by name, generic, or category..."
                style={{
                  flex: 1, padding: "10px 14px", borderRadius: 10,
                  border: "1.5px solid #e2e8f0", fontSize: 14, fontFamily: "inherit",
                  background: "#fff",
                }}
                onFocus={e => e.target.style.borderColor = "#0ea5e9"}
                onBlur={e => e.target.style.borderColor = "#e2e8f0"}
              />
              <button onClick={() => fetchProducts(productSearch)} style={{
                background: "#0ea5e9", color: "#fff", border: "none", borderRadius: 10,
                padding: "10px 20px", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit"
              }}>Search</button>
            </div>
            {loadingProducts ? (
              <div style={{ textAlign: "center", color: "#94a3b8", padding: 40 }}>Loading products...</div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
                {products.map(p => <ProductCard key={p.product_id} p={p} />)}
                {products.length === 0 && (
                  <div style={{ color: "#94a3b8", gridColumn: "1/-1", textAlign: "center", padding: 40 }}>
                    No products found.
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
