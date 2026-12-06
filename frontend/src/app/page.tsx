"use client";

import React, { useState, useEffect } from "react";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://erp-omnichannel-saas.onrender.com";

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
        alert("Erro ao cadastrar empresa: " + (data.detail || "verifique a conexao com o banco."));
      }
    } catch {
      alert("O servidor Render esta acordando. Aguarde 15 segundos e clique novamente.");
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
      setCalcError(data.detail || "Erro no calculo");
      setCalcResult(null);
    } else {
      setCalcResult(data);
    }
  }

  async function simulateMarketplaceSale(channel: "ML" | "SHOPEE") {
    if (!tenant || products.length === 0) {
      setWebhookLog("Cadastre ao menos 1 produto na aba Catalogo e Estoque antes de testar o Webhook.");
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

    setWebhookLog(`Venda recebida via Webhook (${channel}) para ${targetProd.sku}! Estoque baixado automaticamente.`);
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
            Sistema Multi-Tenant para Marketplaces e Gestao Tributaria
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
            {authMode === "LOGIN" ? "Entrar no Sistema" : "Criar Conta Gratis"}
          </button>
          <button
            type="button"
            onClick={() => setAuthMode(authMode === "LOGIN" ? "SIGNUP" : "LOGIN")}
            className="w-full text-xs text-slate-400 underline"
          >
            {authMode === "LOGIN" ? "Ainda nao tem conta? Cadastre-se" : "Ja tem conta? Fazer Login"}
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
            O motor tributario e o calculo de DIFAL serao configurados automaticamente para este CNPJ.
          </p>
          <input
            required
            placeholder="Razao Social / Nome da Loja"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm"
          />
          <input
            required
            placeholder="CNPJ (somente numeros)"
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
                className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2.5 text-sm mt-1"
              >
                {UFS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400">Regime Tributario</label>
              <select
                value={taxRegime}
                onChange={(e) => setTaxRegime(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2.5 text-sm mt-1"
              >
                <option value="MEI">MEI (Teto R$ 81k)</option>
                <option value="SIMPLES_ANEXO_I">Simples Nacional (Anexo I)</option>
                <option value="SIMPLES_ANEXO_II">Simples Nacional (Anexo II)</option>
                <option value="LUCRO_PRESUMIDO">Lucro Presumido</option>
                <option value="LUCRO_REAL">Lucro Real</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={loadingTenant}
            className="w-full bg-emerald-500 text-slate-950 font-bold py-3 rounded-lg"
          >
            {loadingTenant ? "Conectando ao Banco..." : "Ativar ERP e Banco de Dados"}
          </button>
        </form>
      </div>
    );
  }

  const meiPercent = Math.min(100, (Number(tenant.rbt12_accumulated || 0) / 81000) * 100);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <header className="flex flex-wrap justify-between items-center border-b border-slate-800 pb-4 gap-4">
        <div>
          <h1 className="text-xl font-bold">
            {tenant.company_name}{" "}
            <span className="text-xs bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded ml-2">
              {taxRegime} • UF {originUf}
            </span>
          </h1>
          <p className="text-xs text-slate-400">CNPJ: {tenant.cnpj} • Banco PostgreSQL e Webhooks Ativos</p>
        </div>
        <nav className="flex flex-wrap gap-2">
          {(["DRE", "PRODUTOS", "CALCULADORA", "INTEGRACOES"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 rounded-lg text-xs font-bold ${
                activeTab === tab
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-900 text-slate-300 border border-slate-800"
              }`}
            >
              {tab === "DRE" && "DRE & IA"}
              {tab === "PRODUTOS" && "Catalogo & Estoque"}
              {tab === "CALCULADORA" && "Calculadora & DIFAL"}
              {tab === "INTEGRACOES" && "Marketplaces & Webhooks"}
            </button>
          ))}
        </nav>
      </header>

      {activeTab === "PRODUTOS" && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleAddProduct} className="bg-slate-900 p-5 rounded-xl border border-slate-800 space-y-3">
            <h2 className="font-bold text-emerald-400">Cadastrar Novo Produto (SKU)</h2>
            <input
              required
              placeholder="SKU (ex: FONE-ANC-01)"
              value={newSku}
              onChange={(e) => setNewSku(e.target.value)}
              className="w-full bg-slate-800 p-2.5 rounded text-sm"
            />
            <input
              required
              placeholder="Nome do Produto"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full bg-slate-800 p-2.5 rounded text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                required
                placeholder="NCM"
                value={newNcm}
                onChange={(e) => setNewNcm(e.target.value)}
                className="bg-slate-800 p-2.5 rounded text-sm"
              />
              <input
                required
                type="number"
                step="0.01"
                placeholder="CMV R$"
                value={newCmv}
                onChange={(e) => setNewCmv(e.target.value)}
                className="bg-slate-800 p-2.5 rounded text-sm"
              />
              <input
                required
                type="number"
                placeholder="Estoque"
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
                className="bg-slate-800 p-2.5 rounded text-sm"
              />
            </div>
            <button type="submit" className="w-full bg-emerald-500 text-slate-950 font-bold py-2.5 rounded-lg text-sm">
              Salvar no Banco
            </button>
          </form>

          <div className="lg:col-span-2 bg-slate-900 p-5 rounded-xl border border-slate-800 overflow-x-auto">
            <h2 className="font-bold mb-4">Estoque Unificado Omnichannel ({products.length} SKUs)</h2>
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2">SKU</th>
                  <th>Produto</th>
                  <th>NCM</th>
                  <th>CMV</th>
                  <th>Estoque Atual</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="border-b border-slate-800/50">
                    <td className="py-2.5 font-mono text-amber-300">{p.sku}</td>
                    <td>{p.title}</td>
                    <td className="text-slate-400">{p.ncm}</td>
                    <td>R$ {Number(p.cost_cmv).toFixed(2)}</td>
                    <td className={`font-bold ${p.stock_available <= p.reorder_point ? "text-rose-400" : "text-emerald-400"}`}>
                      {p.stock_available} un.
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "CALCULADORA" && (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-slate-900 p-6 rounded-xl border border-slate-800 space-y-3">
            <h2 className="font-bold text-sky-400">Engenharia Reversa de Preco + DIFAL (27 UFs)</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="text-xs text-slate-400">CMV Produto (R$)</label>
                <input value={calcCmv} onChange={(e) => setCalcCmv(e.target.value)} className="w-full bg-slate-800 p-2 rounded mt-1" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Estado Destino (Cliente)</label>
                <select value={calcDestUf} onChange={(e) => setCalcDestUf(e.target.value)} className="w-full bg-slate-800 p-2 rounded mt-1">
                  {UFS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">Comissao Canal (0.17 = 17%)</label>
                <input value={calcChannelComm} onChange={(e) => setCalcChannelComm(e.target.value)} className="w-full bg-slate-800 p-2 rounded mt-1" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Taxa Fixa (R$)</label>
                <input value={calcFixedFee} onChange={(e) => setCalcFixedFee(e.target.value)} className="w-full bg-slate-800 p-2 rounded mt-1" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Frete Medio (R$)</label>
                <input value={calcShip} onChange={(e) => setCalcShip(e.target.value)} className="w-full bg-slate-800 p-2 rounded mt-1" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Margem Liquida Alvo (0.20 = 20%)</label>
                <input value={calcMargin} onChange={(e) => setCalcMargin(e.target.value)} className="w-full bg-slate-800 p-2 rounded mt-1" />
              </div>
            </div>
            {calcError && <p className="text-xs text-rose-400">{calcError}</p>}
            <button onClick={runPricingCalculator} className="w-full bg-sky-500 text-slate-950 font-bold py-2.5 rounded-lg text-sm">
              Calcular Preco Ideal e Piso IA
            </button>
          </div>

          {calcResult && (
            <div className="bg-slate-900 p-6 rounded-xl border border-emerald-700/50 space-y-3">
              <h3 className="font-bold text-emerald-400">Resultado Tributario ({originUf} -&gt; {calcDestUf})</h3>
              <p className="text-3xl font-bold text-white">Preco Ideal: R$ {calcResult.ideal_selling_price}</p>
              <p className="text-sm text-amber-300">Preco Piso (Trava Repricer IA): R$ {calcResult.floor_price_ai}</p>
              <p className="text-xs text-slate-300">
                Imposto Regime: {calcResult.tax_percent}% • DIFAL Destino: {calcResult.difal_percent}%
              </p>
              <p className="text-sm text-emerald-400 font-semibold">
                Lucro Liquido Garantido: R$ {calcResult.estimated_net_profit} / venda
              </p>
            </div>
          )}
        </div>
      )}

      {activeTab === "INTEGRACOES" && (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-slate-900 p-6 rounded-xl border border-slate-800 space-y-4">
            <h2 className="font-bold text-amber-300">Conexao Oficial OAuth2 e Webhooks</h2>
            <p className="text-xs text-slate-400">
              Conecte as contas oficiais para receber pedidos via Webhook e baixar estoque em todos os canais automaticamente.
            </p>
            <div className="flex flex-wrap gap-3">
              <a
                href={`${API_URL}/api/v1/oauth/mercadolivre/connect/${tenant.id}`}
                target="_blank"
                rel="noreferrer"
                className="bg-yellow-400 text-slate-950 font-bold px-4 py-2.5 rounded-lg text-xs"
              >
                Conectar Mercado Livre
              </a>
              <button
                onClick={() => simulateMarketplaceSale("SHOPEE")}
                className="bg-orange-500 text-white font-bold px-4 py-2.5 rounded-lg text-xs"
              >
                Testar Webhook Shopee
              </button>
              <button
                onClick={() => simulateMarketplaceSale("ML")}
                className="bg-sky-500 text-slate-950 font-bold px-4 py-2.5 rounded-lg text-xs"
              >
                Testar Webhook ML
              </button>
            </div>
            {webhookLog && (
              <div className="p-3 bg-emerald-950/60 border border-emerald-600 rounded-lg text-xs text-emerald-200">
                {webhookLog}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "DRE" && (
        <div className="mt-6 space-y-6">
          <div className="bg-slate-900 p-6 rounded-xl border border-slate-800">
            <div className="flex justify-between items-center mb-2">
              <h2 className="font-bold text-lg text-emerald-400">Monitoramento Teto Anual MEI (R$ 81.000,00)</h2>
              <span className="text-sm font-bold text-amber-300">
                R$ {Number(tenant.rbt12_accumulated || 0).toFixed(2)} ({meiPercent.toFixed(1)}%)
              </span>
            </div>
            <div className="w-full bg-slate-800 h-3 rounded-full overflow-hidden">
              <div className="bg-emerald-500 h-full transition-all" style={{ width: `${meiPercent}%` }} />
            </div>
            <p className="text-xs text-slate-400 mt-3">
              Cadastre produtos na aba <strong>Catalogo e Estoque</strong> e simule vendas na aba <strong>Marketplaces e Webhooks</strong> para ver o estoque baixar e o faturamento subir automaticamente aqui.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
