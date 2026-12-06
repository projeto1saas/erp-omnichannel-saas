"use client";

import React, { useState, useEffect } from "react";
import { createClient } from "@supabase/supabase-js";

const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const sbKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = sbUrl && sbKey ? createClient(sbUrl, sbKey) : null;
const API = process.env.NEXT_PUBLIC_API_URL || "https://onrender.com";
const UFS = ["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"];

export default function FullSaasErpApp() {
  const [session, setSession] = useState<any>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"LOGIN" | "SIGNUP">("LOGIN");
  const [authMsg, setAuthMsg] = useState("");

  const [tenant, setTenant] = useState<any>(null);
  const [companyName, setCompanyName] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [originUf, setOriginUf] = useState("PR");
  const [taxRegime, setTaxRegime] = useState("SIMPLES_ANEXO_I");
  const [loading, setLoading] = useState(false);

  const [tab, setTab] = useState<"DRE" | "PRODUTOS" | "CALC" | "MKT">("DRE");
  const [products, setProducts] = useState<any[]>([]);
  const [sku, setSku] = useState("");
  const [title, setTitle] = useState("");
  const [ncm, setNcm] = useState("8518.30.00");
  const [cmv, setCmv] = useState("50.00");
  const [stock, setStock] = useState("25");

  const [cCmv, setCCmv] = useState("65.00");
  const [cUf, setCUf] = useState("BA");
  const [cComm, setCComm] = useState("0.17");
  const [cFee, setCFee] = useState("6.00");
  const [cShip, setCShip] = useState("19.90");
  const [cMargin, setCMargin] = useState("0.20");
  const [calcRes, setCalcRes] = useState<any>(null);
  const [whLog, setWhLog] = useState("");

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) { setSession({ user: { email: email || "admin@erp.com" } }); return; }
    setAuthMsg("Processando...");
    const { error } = authMode === "LOGIN"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    setAuthMsg(error ? error.message : "Acesso liberado!");
  }

  async function handleTenant(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const r = await fetch(`${API}/api/v1/tenants/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_email: session?.user?.email || "admin@erp.com", company_name: companyName, cnpj, origin_uf: originUf, tax_regime: taxRegime }),
      });
      const d = await r.json();
      if (d.tenant) { setTenant(d.tenant); loadProducts(d.tenant.id); }
      else alert("Erro: " + (d.detail || "verifique o banco"));
    } catch { alert("Servidor Render acordando. Aguarde 15s e clique novamente."); }
    finally { setLoading(false); }
  }

  async function loadProducts(tid: string) {
    const r = await fetch(`${API}/api/v1/products/${tid}`);
    if (r.ok) setProducts(await r.json());
  }

  async function addProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    await fetch(`${API}/api/v1/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenant_id: tenant.id, sku, ncm, title, cost_cmv: parseFloat(cmv), stock_available: parseInt(stock, 10) }),
    });
    setSku(""); setTitle(""); loadProducts(tenant.id);
  }

  async function runCalc() {
    const r = await fetch(`${API}/api/v1/pricing/reverse-calculate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regime: taxRegime, origin_uf: originUf, dest_uf: cUf, cost_cmv: parseFloat(cCmv), channel_commission_rate: parseFloat(cComm), channel_fixed_fee: parseFloat(cFee), shipping_cost: parseFloat(cShip), desired_net_margin: parseFloat(cMargin) }),
    });
    const d = await r.json();
    if (r.ok) setCalcRes(d); else alert(d.detail || "Erro no cálculo");
  }

  async function testWebhook(ch: "ML" | "SHOPEE") {
    if (!tenant || products.length === 0) { setWhLog("Cadastre 1 produto na aba Estoque antes."); return; }
    const p = products[0];
    const url = ch === "ML" ? "/api/v1/webhooks/mercadolivre" : "/api/v1/webhooks/shopee";
    const body = ch === "ML"
      ? { topic: "orders_v2", resource: `/orders/MLB-${Date.now()}`, tenant_id: tenant.id, sku: p.sku, quantity: 1, dest_uf: "RJ", gross_amount: 289.9 }
      : { code: 3, tenant_id: tenant.id, data: { status: "READY_TO_SHIP", ordersn: `SHP-${Date.now()}`, item_sku: p.sku, quantity: 1, dest_uf: "BA", total_amount: 189.9 } };
    await fetch(`${API}${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setWhLog(`Venda (${ch}) recebida para ${p.sku}! Estoque baixado no banco.`);
    setTimeout(() => loadProducts(tenant.id), 1200);
  }

  if (!session) return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
      <form onSubmit={handleAuth} className="bg-slate-900 border border-slate-800 p-8 rounded-2xl w-full max-w-md space-y-4">
        <h1 className="text-2xl font-bold text-center">ERP Omnichannel <span className="text-emerald-400">Pro AI</span></h1>
        <input type="email" required placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm" />
        <input type="password" required placeholder="Senha" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm" />
        {authMsg && <p className="text-xs text-amber-300">{authMsg}</p>}
        <button type="submit" className="w-full bg-emerald-500 text-slate-950 font-bold py-3 rounded-lg">{authMode === "LOGIN" ? "Entrar" : "Criar Conta"}</button>
        <button type="button" onClick={() => setAuthMode(authMode === "LOGIN" ? "SIGNUP" : "LOGIN")} className="w-full text-xs text-slate-400 underline">{authMode === "LOGIN" ? "Não tem conta? Cadastre-se" : "Já tem conta? Entrar"}</button>
      </form>
    </div>
  );

  if (!tenant) return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
      <form onSubmit={handleTenant} className="bg-slate-900 border border-slate-800 p-8 rounded-2xl w-full max-w-lg space-y-4">
        <h2 className="text-xl font-bold text-emerald-400">Configure sua Empresa (CNPJ)</h2>
        <input required placeholder="Nome da Loja" value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm" />
        <input required placeholder="CNPJ (somente números)" value={cnpj} onChange={(e) => setCnpj(e.target.value)} className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm" />
        <div className="grid grid-cols-2 gap-3">
          <select value={originUf} onChange={(e) => setOriginUf(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-lg p-2.5 text-sm">{UFS.map((u) => <option key={u} value={u}>{u}</option>)}</select>
          <select value={taxRegime} onChange={(e) => setTaxRegime(e.target.value)} className="bg-slate-800 border border-slate-700 rounded-lg p-2.5 text-sm">
            <option value="MEI">MEI (Teto R$ 81k)</option>
            <option value="SIMPLES_ANEXO_I">Simples Anexo I</option>
            <option value="SIMPLES_ANEXO_II">Simples Anexo II</option>
            <option value="LUCRO_PRESUMIDO">Lucro Presumido</option>
            <option value="LUCRO_REAL">Lucro Real</option>
          </select>
        </div>
        <button type="submit" disabled={loading} className="w-full bg-emerald-500 text-slate-950 font-bold py-3 rounded-lg">{loading ? "Conectando..." : "Ativar ERP"}</button>
      </form>
    </div>
  );

  const meiPct = Math.min(100, (Number(tenant.rbt12_accumulated || 0) / 81000) * 100);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <header className="flex flex-wrap justify-between items-center border-b border-slate-800 pb-4 gap-4">
        <div>
          <h1 className="text-xl font-bold">{tenant.company_name} <span className="text-xs bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded ml-2">{taxRegime} • UF {originUf}</span></h1>
          <p className="text-xs text-slate-400">CNPJ: {tenant.cnpj} • PostgreSQL &amp; Webhooks Ativos</p>
        </div>
        <nav className="flex gap-2">
          {(["DRE", "PRODUTOS", "CALC", "MKT"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 rounded-lg text-xs font-bold ${tab === t ? "bg-emerald-500 text-slate-950" : "bg-slate-900 border border-slate-800"}`}>
              {t === "DRE" ? "DRE & IA" : t === "PRODUTOS" ? "Estoque" : t === "CALC" ? "Calculadora DIFAL" : "Marketplaces"}
            </button>
          ))}
        </nav>
      </header>

      {tab === "PRODUTOS" && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={addProduct} className="bg-slate-900 p-5 rounded-xl border border-slate-800 space-y-3">
            <h2 className="font-bold text-emerald-400">Novo Produto (SKU)</h2>
            <input required placeholder="SKU" value={sku} onChange={(e) => setSku(e.target.value)} className="w-full bg-slate-800 p-2 rounded text-sm" />
