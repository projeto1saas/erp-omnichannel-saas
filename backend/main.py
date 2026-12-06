from fastapi import FastAPI, HTTPException, BackgroundTasks, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from decimal import Decimal
from typing import Literal
import os
import psycopg2
from psycopg2.extras import RealDictCursor
import httpx

app = FastAPI(title="ERP Omnichannel Pro SaaS API", version="3.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DATABASE_URL = os.getenv("DATABASE_URL")

def get_db():
    if not DATABASE_URL:
        raise HTTPException(status_code=500, detail="DATABASE_URL nao configurada.")
    return psycopg2.connect(DATABASE_URL, cursor_factory=RealDictCursor)

@app.get("/")
def health_check():
    return {"status": "online", "service": "ERP Omnichannel Pro API"}

class TenantSetup(BaseModel):
    user_email: str
    company_name: str
    cnpj: str
    origin_uf: str = "PR"
    tax_regime: Literal["MEI", "SIMPLES_ANEXO_I", "SIMPLES_ANEXO_II", "LUCRO_PRESUMIDO", "LUCRO_REAL"] = "SIMPLES_ANEXO_I"

@app.post("/api/v1/tenants/register")
def register_tenant(data: TenantSetup):
    conn = get_db()
    cur = conn.cursor()
    try:
        clean_cnpj = "".join(filter(str.isdigit, data.cnpj))
        cur.execute("""
            INSERT INTO tenants (company_name, cnpj, origin_uf, tax_regime)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (cnpj) DO UPDATE SET company_name = EXCLUDED.company_name
            RETURNING id, company_name, cnpj, origin_uf, tax_regime, rbt12_accumulated;
        """, (data.company_name, clean_cnpj, data.origin_uf, data.tax_regime))
        tenant = cur.fetchone()

        default_channels = [
            ("ML_CLASSIC", 0.1200, 6.00, 19.90),
            ("ML_PREMIUM", 0.1700, 6.00, 19.90),
            ("SHOPEE", 0.2000, 4.00, 0.00),
            ("AMAZON_FBA", 0.1500, 5.50, 22.00),
            ("MAGALU", 0.1800, 5.00, 18.00),
        ]
        for code, comm, fee, ship in default_channels:
            cur.execute("""
                INSERT INTO marketplace_channels (tenant_id, channel_code, commission_rate, fixed_fee_per_item, avg_shipping_cost)
                VALUES (%s, %s, %s, %s, %s)
            """, (tenant["id"], code, comm, fee, ship))

        conn.commit()
        return {"status": "ok", "tenant": tenant}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        cur.close()
        conn.close()

class ProductCreate(BaseModel):
    tenant_id: str
    sku: str
    ncm: str
    title: str
    cost_cmv: Decimal
    stock_available: int
    reorder_point: int = 10
    min_net_margin: Decimal = Decimal("0.12")

@app.get("/api/v1/products/{tenant_id}")
def list_products(tenant_id: str):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT * FROM products WHERE tenant_id = %s ORDER BY title ASC;", (tenant_id,))
    items = cur.fetchall()
    cur.close()
    conn.close()
    return items

@app.post("/api/v1/products")
def create_product(prod: ProductCreate):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            INSERT INTO products (tenant_id, sku, ncm, title, cost_cmv, stock_available, reorder_point, min_net_margin)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (tenant_id, sku) DO UPDATE SET
                title = EXCLUDED.title,
                cost_cmv = EXCLUDED.cost_cmv,
                stock_available = EXCLUDED.stock_available
            RETURNING *;
        """, (prod.tenant_id, prod.sku.upper(), prod.ncm, prod.title, prod.cost_cmv, prod.stock_available, prod.reorder_point, prod.min_net_margin))
        created = cur.fetchone()
        conn.commit()
        return created
    finally:
        cur.close()
        conn.close()
SOUTH_SOUTHEAST_UFS = {"SP", "RJ", "MG", "PR", "SC", "RS"}

def get_interstate_icms(origin_uf: str, dest_uf: str) -> Decimal:
    if origin_uf == dest_uf:
        return Decimal("0.00")
    if origin_uf in SOUTH_SOUTHEAST_UFS and dest_uf not in SOUTH_SOUTHEAST_UFS:
        return Decimal("0.07")
    return Decimal("0.12")

class PricingCalcInput(BaseModel):
    regime: Literal["MEI", "SIMPLES_ANEXO_I", "SIMPLES_ANEXO_II", "LUCRO_PRESUMIDO", "LUCRO_REAL"]
    origin_uf: str
    dest_uf: str
    cost_cmv: Decimal
    channel_commission_rate: Decimal
    channel_fixed_fee: Decimal
    shipping_cost: Decimal
    desired_net_margin: Decimal
    simples_rate: Decimal = Decimal("0.073")

@app.post("/api/v1/pricing/reverse-calculate")
def reverse_pricing_calculator(data: PricingCalcInput):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT internal_icms_rate, fcp_rate FROM difal_matrix WHERE dest_uf = %s;", (data.dest_uf,))
    uf_row = cur.fetchone()
    cur.close()
    conn.close()

    internal_icms = Decimal(str(uf_row["internal_icms_rate"])) if uf_row else Decimal("0.18")
    fcp_rate = Decimal(str(uf_row["fcp_rate"])) if uf_row else Decimal("0.00")
    inter_icms = get_interstate_icms(data.origin_uf, data.dest_uf)

    tax_rate = Decimal("0.00")
    difal_rate = Decimal("0.00")

    if data.regime != "MEI" and data.origin_uf != data.dest_uf:
        difal_rate = max(Decimal("0.00"), (internal_icms + fcp_rate) - inter_icms)

    if data.regime in ("SIMPLES_ANEXO_I", "SIMPLES_ANEXO_II"):
        tax_rate = data.simples_rate
    elif data.regime == "LUCRO_PRESUMIDO":
        icms_rate = internal_icms if data.origin_uf == data.dest_uf else inter_icms
        tax_rate = Decimal("0.0593") + icms_rate
    elif data.regime == "LUCRO_REAL":
        icms_rate = internal_icms if data.origin_uf == data.dest_uf else inter_icms
        tax_rate = Decimal("0.0925") + icms_rate

    denominator = Decimal("1.00") - (data.channel_commission_rate + tax_rate + difal_rate + data.desired_net_margin)
    if denominator <= Decimal("0.05"):
        raise HTTPException(status_code=400, detail="Combinacao de taxas e margem inviavel.")

    fixed_costs = data.cost_cmv + data.channel_fixed_fee + data.shipping_cost
    ideal_price = fixed_costs / denominator

    floor_denom = Decimal("1.00") - (data.channel_commission_rate + tax_rate + difal_rate + Decimal("0.05"))
    floor_price = fixed_costs / max(Decimal("0.05"), floor_denom)

    return {
        "ideal_selling_price": round(ideal_price, 2),
        "floor_price_ai": round(floor_price, 2),
        "difal_percent": round(difal_rate * 100, 2),
        "tax_percent": round(tax_rate * 100, 2),
        "estimated_net_profit": round(ideal_price * data.desired_net_margin, 2)
    }

ML_APP_ID = os.getenv("ML_APP_ID", "SEU_APP_ID_MERCADO_LIVRE")
ML_CLIENT_SECRET = os.getenv("ML_CLIENT_SECRET", "SEU_SECRET_ML")
ML_REDIRECT_URI = os.getenv("ML_REDIRECT_URI", "https://onrender.com")

@app.get("/api/v1/oauth/mercadolivre/connect/{tenant_id}")
def connect_mercadolivre(tenant_id: str):
    auth_url = f"https://mercadolivre.com.br{ML_APP_ID}&redirect_uri={ML_REDIRECT_URI}&state={tenant_id}"
    return {"authorization_url": auth_url}

@app.get("/api/v1/oauth/mercadolivre/callback")
async def mercadolivre_callback(code: str, state: str):
    async with httpx.AsyncClient() as client:
        resp = await client.post("https://mercadolibre.com", data={
            "grant_type": "authorization_code",
            "client_id": ML_APP_ID,
            "client_secret": ML_CLIENT_SECRET,
            "code": code,
            "redirect_uri": ML_REDIRECT_URI,
        })
        tokens = resp.json()
    return {"status": "Mercado Livre conectado!", "tenant_id": state, "ml_response": tokens}

async def process_stock_deduction(tenant_id: str, sku: str, qty: int, ext_id: str, dest_uf: str, gross: Decimal):
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("SELECT id, cost_cmv, stock_available FROM products WHERE tenant_id = %s AND sku = %s FOR UPDATE;", (tenant_id, sku))
        prod = cur.fetchone()
        if not prod:
            return
        new_stock = max(0, prod["stock_available"] - qty)
        cur.execute("UPDATE products SET stock_available = %s WHERE id = %s;", (new_stock, prod["id"]))
        total_cmv = Decimal(str(prod["cost_cmv"])) * qty
        comm = gross * Decimal("0.16")
        net = gross - total_cmv - comm
        cur.execute("""
            INSERT INTO orders (tenant_id, external_order_id, dest_uf, status, gross_amount, channel_commission, channel_fixed_fee, shipping_cost, tax_amount, difal_amount, total_cmv, net_profit)
            VALUES (%s, %s, %s, 'INVOICED', %s, %s, 6.00, 19.90, %s, 0.00, %s, %s)
            ON CONFLICT (tenant_id, external_order_id) DO NOTHING;
        """, (tenant_id, ext_id, dest_uf, gross, comm, gross * Decimal("0.073"), total_cmv, net))
        cur.execute("UPDATE tenants SET rbt12_accumulated = rbt12_accumulated + %s WHERE id = %s;", (gross, tenant_id))
        conn.commit()
    except Exception:
        conn.rollback()
    finally:
        cur.close()
        conn.close()

@app.post("/api/v1/webhooks/mercadolivre")
async def webhook_ml(request: Request, bg: BackgroundTasks):
    body = await request.json()
    if body.get("topic") == "orders_v2":
        res = body.get("resource", "")
        bg.add_task(process_stock_deduction, body.get("tenant_id", ""), body.get("sku", "SKU-001"), int(body.get("quantity", 1)), res.split("/")[-1], body.get("dest_uf", "RJ"), Decimal(str(body.get("gross_amount", "289.90"))))
    return {"received": True}

@app.post("/api/v1/webhooks/shopee")
async def webhook_shopee(request: Request, bg: BackgroundTasks):
    body = await request.json()
    data = body.get("data", {})
    if body.get("code") == 3 and data.get("status") == "READY_TO_SHIP":
        bg.add_task(process_stock_deduction, body.get("tenant_id", ""), data.get("item_sku", "SKU-002"), int(data.get("quantity", 1)), data.get("ordersn", "SHP-AUTO"), data.get("dest_uf", "BA"), Decimal(str(data.get("total_amount", "149.90"))))
    return {"received": True}
