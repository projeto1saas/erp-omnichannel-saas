from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from decimal import Decimal
from typing import Literal, Optional

app = FastAPI(title="ERP Omnichannel Pro API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SOUTH_SOUTHEAST_UFS = {"SP", "RJ", "MG", "PR", "SC", "RS"}

def get_interstate_icms(origin_uf: str, dest_uf: str) -> Decimal:
    if origin_uf == dest_uf:
        return Decimal("0.00")
    if origin_uf in SOUTH_SOUTHEAST_UFS and dest_uf not in SOUTH_SOUTHEAST_UFS:
        return Decimal("0.07")
    return Decimal("0.12")

class TaxSimulationInput(BaseModel):
    regime: Literal["MEI", "SIMPLES_ANEXO_I", "SIMPLES_ANEXO_II", "LUCRO_PRESUMIDO", "LUCRO_REAL"]
    origin_uf: str
    dest_uf: str
    selling_price: Decimal
    cost_cmv: Decimal
    channel_commission_rate: Decimal
    channel_fixed_fee: Decimal
    shipping_cost: Decimal
    internal_dest_icms: Decimal
    fcp_rate: Decimal = Decimal("0.00")
    simples_rate: Decimal = Decimal("0.073")
    rbt12_accumulated: Decimal = Decimal("0.00")

@app.get("/")
def health_check():
    return {"status": "online", "service": "ERP Omnichannel Pro API"}

@app.post("/api/v1/tax-engine/calculate")
def calculate_unit_economics(data: TaxSimulationInput):
    price = data.selling_price
    if price <= 0:
        raise HTTPException(status_code=400, detail="Preço de venda deve ser maior que zero.")

    commission = price * data.channel_commission_rate
    marketplace_total = commission + data.channel_fixed_fee + data.shipping_cost

    tax_federal_state = Decimal("0.00")
    tax_credits = Decimal("0.00")
    mei_alert: Optional[str] = None

    if data.regime == "MEI":
        tax_federal_state = Decimal("0.00")
        if data.rbt12_accumulated + price > Decimal("81000.00"):
            mei_alert = "ALERTA CRÍTICO: Ultrapassa o teto anual do MEI (R$ 81.000,00)."
        elif data.rbt12_accumulated + price > Decimal("64800.00"):
            mei_alert = "ATENÇÃO: Faturamento acima de 80% do teto MEI."
    elif data.regime in ("SIMPLES_ANEXO_I", "SIMPLES_ANEXO_II"):
        tax_federal_state = price * data.simples_rate
    elif data.regime == "LUCRO_PRESUMIDO":
        inter_icms = get_interstate_icms(data.origin_uf, data.dest_uf)
        icms_debit = price * (data.internal_dest_icms if data.origin_uf == data.dest_uf else inter_icms)
        federal_presumido = price * Decimal("0.0593")
        tax_federal_state = federal_presumido + icms_debit
    elif data.regime == "LUCRO_REAL":
        inter_icms = get_interstate_icms(data.origin_uf, data.dest_uf)
        icms_debit = price * (data.internal_dest_icms if data.origin_uf == data.dest_uf else inter_icms)
        icms_credit = data.cost_cmv * Decimal("0.12")
        pis_cofins_debit = price * Decimal("0.0925")
        pis_cofins_credit = data.cost_cmv * Decimal("0.0925")
        tax_credits = icms_credit + pis_cofins_credit
        tax_federal_state = max(Decimal("0.00"), (icms_debit + pis_cofins_debit) - tax_credits)

    difal_amount = Decimal("0.00")
    if data.regime != "MEI" and data.origin_uf != data.dest_uf:
        inter_rate = get_interstate_icms(data.origin_uf, data.dest_uf)
        difal_rate = max(Decimal("0.00"), (data.internal_dest_icms + data.fcp_rate) - inter_rate)
        difal_amount = price * difal_rate

    net_profit = price - data.cost_cmv - marketplace_total - tax_federal_state - difal_amount

    if data.regime == "LUCRO_REAL" and net_profit > 0:
        irpj_csll = net_profit * Decimal("0.24")
        tax_federal_state += irpj_csll
        net_profit -= irpj_csll

    net_margin = (net_profit / price) * Decimal("100")

    return {
        "regime": data.regime,
        "gross_price": round(price, 2),
        "marketplace_costs": round(marketplace_total, 2),
        "taxes_total": round(tax_federal_state, 2),
        "difal_total": round(difal_amount, 2),
        "tax_credits_applied": round(tax_credits, 2),
        "net_profit": round(net_profit, 2),
        "net_margin_percent": round(net_margin, 2),
        "mei_status_alert": mei_alert
    }

class OrderWebhookPayload(BaseModel):
    tenant_id: str
    channel: str
    external_order_id: str
    sku: str
    quantity: int
    status: Literal["PAID", "INVOICED", "CANCELED"]

async def sync_stock_to_all_marketplaces(tenant_id: str, sku: str, new_stock: int):
    print(f"[SYNC-BOT] SKU {sku} atualizado para {new_stock} un. em TODOS os canais do tenant {tenant_id}.")

@app.post("/api/v1/webhooks/orders")
async def receive_marketplace_order(payload: OrderWebhookPayload, background_tasks: BackgroundTasks):
    simulated_current_stock = 45
    if payload.status in ("PAID", "INVOICED"):
        if simulated_current_stock < payload.quantity:
            raise HTTPException(status_code=409, detail="Ruptura de estoque detectada.")
        new_stock = simulated_current_stock - payload.quantity
        background_tasks.add_task(sync_stock_to_all_marketplaces, payload.tenant_id, payload.sku, new_stock)
        return {
            "event": "STOCK_DEDUCTED_AND_SYNCED",
            "sku": payload.sku,
            "previous_stock": simulated_current_stock,
            "new_stock": new_stock,
            "nfe_queue": "DISPATCHED"
        }
    return {"event": "IGNORED_STATUS", "status": payload.status}

class RepricerRequest(BaseModel):
    sku: str
    current_price: Decimal
    floor_price: Decimal
    competitor_price: Decimal
    competitor_is_full: bool

@app.post("/api/v1/ai/repricer-decision")
def ai_repricer_agent(req: RepricerRequest):
    target_price = req.competitor_price - Decimal("0.50")
    if target_price >= req.floor_price:
        return {
            "action": "AUTO_UPDATE_PRICE",
            "new_price": round(target_price, 2),
            "reason": f"Preço ajustado para ganhar a BuyBox mantendo margem acima do piso (R$ {req.floor_price})."
        }
    return {
        "action": "HOLD_PRICE_AND_CREATE_KIT",
        "new_price": round(req.current_price, 2),
        "reason": f"Concorrente abaixo do piso tributário (R$ {req.floor_price}). Guerra de preços bloqueada.",
        "ai_recommendation": f"Criar anúncio Kit com 2 unidades de {req.sku} para diluir frete e taxa fixa."
    }
