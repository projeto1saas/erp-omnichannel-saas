"use client";

import React, { useState, useEffect } from "react";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://onrender.com";

const UFS = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO",
  "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR",
  "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"
];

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
  const [loadingTenant, setLoadingTenant] = useState(false);

  const [activeTab, setActiveTab] = useState<"DRE" | "PRODUTOS" | "CALCULADORA" | "INTEGRACOES">("DRE");

  const [products, setProducts] = useState<any[]>([]);
  const [newSku, setNewSku] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newNcm, setNewNcm] = useState("8518.30.00");
  const [newCmv, setNewCmv] = useState("50.00");
  const [newStock, setNewStock] = useState("25");

  const [calcCmv, setCalcCmv] = useState("65.00");
  const [calcDestUf, setCalcDestUf] = useState("BA");
  const [calcChannelComm, setCalcChannelComm] = useState("0.17");
  const [calcFixedFee, setCalcFixedFee] = useState("6.00");
  const [calcShip, setCalcShip] = useState("19.90");
  const [calcMargin, setCalcMargin] = useState("0.20");
  const [calcResult, setCalcResult] = useState<any>(null);
  const [calcError, setCalcError] = useState("");

  const [webhookLog, setWebhookLog] = useState<string>("");

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, sess) => setSession(sess));
    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setSession({ user: { email: email || "admin@erpsaas.com.br" } });
      return;
    }
    setAuthMsg("Autenticando...");
    const { error } =
      authMode === "LOGIN"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });

    if (error) setAuthMsg(error.message);
    else setAuthMsg("Acesso autorizado!");
  }

  async function handleRegisterTenant(e: React.FormEvent) {
    e.preventDefault();
    setLoadingTenant(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/tenants/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_email: session?.user?.email || "admin@empresa.com",
          company_name: companyName,
          cnpj,
          origin_uf: originUf,
          tax_regime: taxRegime,
        }),
      });
      const data = await res.json();
      if (data.tenant) {
        setTenant(data.tenant);
        loadProducts(data.tenant.id);
      } else {
        alert("Erro ao cadastrar empresa: " + (data.detail || "verifique a conexão com o banco."));
      }
    } catch {
      alert("O servidor Render está acordando. Aguarde 15 segundos e clique novamente.");
    } finally {
      setLoadingTenant(false);
    }
  }

  async function loadProducts(tenantId: string) {
    const res = await fetch(`${API_URL}/api/v1/products/${tenantId}`);
    if (res.ok) setProducts(await res.json());
  }

  async function handleAddProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    await fetch(`${API_URL}/api/v1/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenant_id: tenant.id,
        sku: newSku,
        ncm: newNcm,
        title: newTitle,
        cost_cmv: parseFloat(newCmv),
        stock_available: parseInt(newStock, 10),
      }),
    });
    setNewSku("");
    setNewTitle("");
    loadProducts(tenant.id);
  }

  async function runPricingCalculator() {
    setCalcError("");
    const res = await fetch(`${API_URL}/api/v1/pricing/reverse-calculate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        regime: taxRegime,
        origin_uf: originUf,
        dest_uf: calcDestUf,
        cost_cmv: parseFloat(calcCmv),
        channel_commission_rate: parseFloat(calcChannelComm),
        channel_fixed_fee: parseFloat(calcFixedFee),
        shipping_cost: parseFloat(calcShip),
        desired_net_margin: parseFloat(calcMargin),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCalcError(data.detail || "Erro no cálculo");
      setCalcResult(null);
    } else {
      setCalcResult(data);
    }
  }

  async function simulateMarketplaceSale(channel: "ML" | "SHOPEE") {
    if (!tenant || products.length === 0) {
      setWebhookLog("Cadastre ao menos 1 produto na aba Catálogo & Estoque antes de testar o Webhook.");
      return;
    }
    const targetProd = products[0];
    const endpoint = channel === "ML" ? "/api/v1/webhooks/mercadolivre" : "/api/v1/webhooks/shopee";
    const payload =
      channel === "ML"
        ? {
            topic: "orders_v2",
            resource: `/orders/MLB-${Date.now()}`,
            tenant_id: tenant.id,
            sku: targetProd.sku,
            quantity: 1,
            dest_uf: "RJ",
            gross_amount: 289.9,
          }
        : {
            code: 3,
            tenant_id: tenant.id,
            data: {
              status: "READY_TO_SHIP",
              ordersn: `SHP-${Date.now()}`,
              item_sku: targetProd.sku,
              quantity: 1,
              dest_uf: "BA",
              total_amount: 189.9,
            },
          };

    await fetch(`${API_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    setWebhookLog(`Venda recebida via Webhook (${channel}) para ${targetProd.sku}! Estoque baixado automaticamente no PostgreSQL.`);
    setTimeout(() => loadProducts(tenant.id), 1200);
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <form onSubmit={handleAuth} className="bg-slate-900 border border-slate-800 p-8 rounded-2xl w-full max-w-md space-y-4">
          <h1 className="text-2xl font-bold text-center">
            ERP Omnichannel <span className="text-emerald-400">Pro AI</span>
          </h1>
          <p className="text-xs text-slate-400 text-center">
            Sistema Multi-Tenant para Marketplaces &amp; Gestão Tributária
          </p>
          <input
            type="email"
            required
            placeholder="Seu e-mail corporativo"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm"
          />
          <input
            type="password"
            required
            placeholder="Senha"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm"
          />
          {authMsg && <p className="text-xs text-amber-300">{authMsg}</p>}
          <button type="submit" className="w-full bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold py-3 rounded-lg">
            {authMode === "LOGIN" ? "Entrar no Sistema" : "Criar Conta Grátis"}
          </button>
          <button
            type="button"
            onClick={() => setAuthMode(authMode === "LOGIN" ? "SIGNUP" : "LOGIN")}
            className="w-full text-xs text-slate-400 underline"
          >
            {authMode === "LOGIN" ? "Ainda não tem conta? Cadastre-se" : "Já tem conta? Fazer Login"}
          </button>
        </form>
      </div>
    );
  }

  if (!tenant) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <form onSubmit={handleRegisterTenant} className="bg-slate-900 border border-slate-800 p-8 rounded-2xl w-full max-w-lg space-y-4">
          <h2 className="text-xl font-bold text-emerald-400">Configure sua Empresa (CNPJ)</h2>
          <p className="text-xs text-slate-400">
            O motor tributário e o cálculo de DIFAL serão configurados automaticamente para este CNPJ.
          </p>
          <input
            required
            placeholder="Razão Social / Nome da Loja"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm"
          />
          <input
            required
            placeholder="CNPJ (somente números)"
            value={cnpj}
            onChange={(e) => setCnpj(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400">UF de Origem (CD)</label>
              <select
                value={originUf}
                onChange={(e) => setOriginUf(e.target.value)}
