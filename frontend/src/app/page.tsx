"use client";

import React, { useState, useMemo } from "react";

type TaxRegime = "MEI" | "SIMPLES_ANEXO_I" | "SIMPLES_ANEXO_II" | "LUCRO_PRESUMIDO" | "LUCRO_REAL";

const INITIAL_ORDERS = [
  { id: "MLB-9012", channel: "Mercado Livre", uf: "SP", gross: 289.90, cmv: 95.00, fee: 46.38, ship: 19.90 },
  { id: "SHP-4410", channel: "Shopee", uf: "BA", gross: 149.90, cmv: 42.00, fee: 33.98, ship: 0.00 },
  { id: "AMZ-7731", channel: "Amazon FBA", uf: "RJ", gross: 459.00, cmv: 165.00, fee: 68.85, ship: 24.50 },
  { id: "MGL-3309", channel: "Magalu", uf: "CE", gross: 199.90, cmv: 68.00, fee: 35.98, ship: 18.00 },
];

export default function OmnichannelErpDashboard() {
  const [regime, setRegime] = useState<TaxRegime>("SIMPLES_ANEXO_I");
  const [originUf, setOriginUf] = useState<string>("PR");
  const [rbt12Base, setRbt12Base] = useState<number>(68500);
  const [autoRepricerActive, setAutoRepricerActive] = useState<boolean>(true);

  const dre = useMemo(() => {
    let grossTotal = 0;
    let cmvTotal = 0;
    let mktTotal = 0;
    let taxTotal = 0;
    let difalTotal = 0;

    INITIAL_ORDERS.forEach((o) => {
      grossTotal += o.gross;
      cmvTotal += o.cmv;
      mktTotal += o.fee + o.ship;

      const isInterstate = originUf !== o.uf;
      const interRate = ["BA", "CE"].includes(o.uf) ? 0.07 : 0.12;
      const destInternal = o.uf === "RJ" ? 0.22 : o.uf === "BA" ? 0.205 : 0.20;

      if (regime === "MEI") {
        taxTotal += 75.90 / INITIAL_ORDERS.length;
      } else if (regime.startsWith("SIMPLES")) {
        const rate = regime === "SIMPLES_ANEXO_I" ? 0.073 : 0.085;
        taxTotal += o.gross * rate;
        if (isInterstate) difalTotal += o.gross * Math.max(0, destInternal - interRate);
      } else if (regime === "LUCRO_PRESUMIDO") {
        const icms = o.gross * (isInterstate ? interRate : 0.195);
        taxTotal += o.gross * 0.0593 + icms;
        if (isInterstate) difalTotal += o.gross * Math.max(0, destInternal - interRate);
      } else if (regime === "LUCRO_REAL") {
        const icmsNet = Math.max(0, o.gross * (isInterstate ? interRate : 0.195) - o.cmv * 0.12);
        const pisCofinsNet = Math.max(0, (o.gross - o.cmv) * 0.0925);
        taxTotal += icmsNet + pisCofinsNet;
        if (isInterstate) difalTotal += o.gross * Math.max(0, destInternal - interRate);
      }
    });

    const netRevenue = grossTotal - taxTotal - difalTotal;
    const grossProfit = netRevenue - cmvTotal;
    let netProfit = grossProfit - mktTotal;

    if (regime === "LUCRO_REAL" && netProfit > 0) {
      const irpjCsll = netProfit * 0.24;
      taxTotal += irpjCsll;
      netProfit -= irpjCsll;
    }

    const projectedAnnual = rbt12Base + grossTotal;
    const meiLimitPercent = (projectedAnnual / 81000) * 100;

    return {
      grossTotal,
      taxTotal,
      difalTotal,
      cmvTotal,
      mktTotal,
      netProfit,
      margin: (netProfit / grossTotal) * 100,
      meiLimitPercent,
      projectedAnnual,
    };
  }, [regime, originUf, rbt12Base]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 font-sans">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-slate-800 pb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">ERP Omnichannel Pro <span className="text-emerald-400">AI</span></h1>
          <p className="text-sm text-slate-400">Automação Total • Baixa de Estoque em Tempo Real • Motor Tributário 27 UFs</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 bg-slate-900 p-3 rounded-xl border border-slate-800">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Regime Tributário (CNPJ)</label>
            <select
              value={regime}
              onChange={(e) => setRegime(e.target.value as TaxRegime)}
              className="bg-slate-800 text-amber-300 font-semibold px-3 py-1.5 rounded-lg border border-slate-700"
            >
              <option value="MEI">MEI (Teto R$ 81k/ano)</option>
              <option value="SIMPLES_ANEXO_I">Simples Nacional - Anexo I</option>
              <option value="SIMPLES_ANEXO_II">Simples Nacional - Anexo II</option>
              <option value="LUCRO_PRESUMIDO">Lucro Presumido</option>
              <option value="LUCRO_REAL">Lucro Real (Créditos PIS/COFINS/ICMS)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">UF Origem</label>
            <select
              value={originUf}
              onChange={(e) => setOriginUf(e.target.value)}
              className="bg-slate-800 text-white px-3 py-1.5 rounded-lg border border-slate-700"
            >
              <option value="PR">PR</option>
              <option value="SP">SP</option>
              <option value="SC">SC</option>
              <option value="MG">MG</option>
              <option value="GO">GO</option>
            </select>
          </div>
        </div>
      </header>

      {regime === "MEI" && (
        <div className={`mt-6 p-4 rounded-xl border ${dre.meiLimitPercent > 85 ? "bg-red-950/50 border-red-500 text-red-200" : "bg-emerald-950/40 border-emerald-600 text-emerald-200"}`}>
          <div className="flex justify-between items-center">
            <span className="font-semibold">Monitoramento Teto Anual MEI (R$ 81.000,00)</span>
            <span className="font-bold">{dre.meiLimitPercent.toFixed(1)}% utilizado (R$ {dre.projectedAnnual.toFixed(2)})</span>
          </div>
          <div className="w-full bg-slate-800 h-2.5 rounded-full mt-2 overflow-hidden">
            <div className="bg-amber-400 h-full transition-all" style={{ width: `${Math.min(100, dre.meiLimitPercent)}%` }} />
          </div>
        </div>
      )}

      <section className="grid grid-cols-1 md:grid-cols-5 gap-4 mt-6">
        <KpiCard title="Receita Bruta" value={dre.grossTotal} color="text-white" />
        <KpiCard title="Impostos (Regime)" value={-dre.taxTotal} color="text-rose-400" />
        <KpiCard title="DIFAL Interestadual" value={-dre.difalTotal} color="text-orange-400" />
        <KpiCard title="Taxas Mkt + Frete + CMV" value={-(dre.mktTotal + dre.cmvTotal)} color="text-slate-300" />
        <KpiCard title={`Lucro Líquido (${dre.margin.toFixed(1)}%)`} value={dre.netProfit} color="text-emerald-400" highlight />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-8">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <div className="flex justify-between items-center mb-4">
            <h2 className="font-bold text-lg text-sky-400">Agente IA Repricer & Concorrência</h2>
            <button
              onClick={() => setAutoRepricerActive(!autoRepricerActive)}
              className={`px-3 py-1 rounded-full text-xs font-bold ${autoRepricerActive ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500" : "bg-slate-800 text-slate-400"}`}
            >
              {autoRepricerActive ? "PILOTO AUTOMÁTICO ATIVO" : "PAUSADO"}
            </button>
          </div>
          <ul className="space-y-3 text-sm">
            <li className="p-3 bg-slate-950 rounded-lg border border-slate-800 flex justify-between">
              <span><strong>SKU-001 (Fone ANC):</strong> Concorrente baixou para R$ 284,90</span>
              <span className="text-emerald-400 font-semibold">Ajustado p/ R$ 284,40 (BuyBox)</span>
            </li>
            <li className="p-3 bg-slate-950 rounded-lg border border-slate-800 flex justify-between">
              <span><strong>SKU-004 (Smartwatch):</strong> Concorrente a R$ 179,00 (Abaixo do Piso)</span>
              <span className="text-amber-400 font-semibold">Bloqueado • Sugerido Kit 2un</span>
            </li>
          </ul>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h2 className="font-bold text-lg text-purple-400 mb-4">Agente CFO Tributário (Diagnóstico IA)</h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Com o volume atual de vendas interestaduais e margem média de produto, o regime{" "}
            <strong className="text-amber-300">{regime}</strong> gera um lucro líquido de{" "}
            <strong className="text-emerald-400">R$ {dre.netProfit.toFixed(2)}</strong> neste lote.
          </p>
        </div>
      </section>
    </div>
  );
}

function KpiCard({ title, value, color, highlight = false }: { title: string; value: number; color: string; highlight?: boolean }) {
  return (
    <div className={`p-4 rounded-xl border ${highlight ? "bg-emerald-950/30 border-emerald-600" : "bg-slate-900 border-slate-800"}`}>
      <p className="text-xs text-slate-400">{title}</p>
      <p className={`text-xl font-bold mt-1 ${color}`}>
        {value < 0 ? `- R$ ${Math.abs(value).toFixed(2)}` : `R$ ${value.toFixed(2)}`}
      </p>
    </div>
  );
}
