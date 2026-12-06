-- ==========================================================
-- SCHEMA POSTGRESQL - SAAS ERP OMNICHANNEL & MOTOR FISCAL
-- ==========================================================

CREATE TYPE tax_regime_enum AS ENUM (
    'MEI',
    'SIMPLES_ANEXO_I',
    'SIMPLES_ANEXO_II',
    'LUCRO_PRESUMIDO',
    'LUCRO_REAL'
);

CREATE TYPE order_status_enum AS ENUM ('PENDING', 'PAID', 'INVOICED', 'SHIPPED', 'CANCELED');

CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_name VARCHAR(255) NOT NULL,
    cnpj VARCHAR(14) UNIQUE NOT NULL,
    origin_uf CHAR(2) NOT NULL DEFAULT 'PR',
    tax_regime tax_regime_enum NOT NULL DEFAULT 'SIMPLES_ANEXO_I',
    rbt12_accumulated NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    mei_annual_limit NUMERIC(15,2) NOT NULL DEFAULT 81000.00,
    simples_effective_rate NUMERIC(6,4) DEFAULT 0.0730,
    fixed_opex_monthly NUMERIC(12,2) DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE difal_matrix (
    dest_uf CHAR(2) PRIMARY KEY,
    internal_icms_rate NUMERIC(5,4) NOT NULL,
    fcp_rate NUMERIC(5,4) NOT NULL DEFAULT 0.0000
);

INSERT INTO difal_matrix (dest_uf, internal_icms_rate, fcp_rate) VALUES
('AC', 0.1900, 0.0000), ('AL', 0.1900, 0.0100), ('AM', 0.2000, 0.0000),
('AP', 0.1800, 0.0000), ('BA', 0.2050, 0.0000), ('CE', 0.2000, 0.0000),
('DF', 0.2000, 0.0000), ('ES', 0.1700, 0.0000), ('GO', 0.1900, 0.0000),
('MA', 0.2200, 0.0000), ('MG', 0.1800, 0.0000), ('MS', 0.1700, 0.0000),
('MT', 0.1700, 0.0000), ('PA', 0.1900, 0.0000), ('PB', 0.2000, 0.0000),
('PE', 0.2050, 0.0000), ('PI', 0.2100, 0.0000), ('PR', 0.1950, 0.0000),
('RJ', 0.2000, 0.0200), ('RN', 0.1800, 0.0000), ('RO', 0.1950, 0.0000),
('RR', 0.2000, 0.0000), ('RS', 0.1700, 0.0000), ('SC', 0.1700, 0.0000),
('SE', 0.1900, 0.0100), ('SP', 0.1800, 0.0000), ('TO', 0.2000, 0.0000);

CREATE TABLE marketplace_channels (
    id SERIAL PRIMARY KEY,
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    channel_code VARCHAR(50) NOT NULL,
    commission_rate NUMERIC(5,4) NOT NULL,
    fixed_fee_per_item NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    avg_shipping_cost NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    api_credentials JSONB
);

CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    sku VARCHAR(64) NOT NULL,
    ncm VARCHAR(10) NOT NULL,
    title VARCHAR(255) NOT NULL,
    cost_cmv NUMERIC(12,2) NOT NULL,
    pis_cofins_credit_rate NUMERIC(5,4) DEFAULT 0.0925,
    icms_credit_rate NUMERIC(5,4) DEFAULT 0.1200,
    stock_available INTEGER NOT NULL DEFAULT 0,
    stock_reserved INTEGER NOT NULL DEFAULT 0,
    reorder_point INTEGER NOT NULL DEFAULT 10,
    min_net_margin NUMERIC(5,4) NOT NULL DEFAULT 0.1200,
    UNIQUE(tenant_id, sku)
);

CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    external_order_id VARCHAR(100) NOT NULL,
    channel_id INTEGER REFERENCES marketplace_channels(id),
    dest_uf CHAR(2) REFERENCES difal_matrix(dest_uf),
    status order_status_enum NOT NULL DEFAULT 'PENDING',
    gross_amount NUMERIC(12,2) NOT NULL,
    channel_commission NUMERIC(12,2) NOT NULL,
    channel_fixed_fee NUMERIC(12,2) NOT NULL,
    shipping_cost NUMERIC(12,2) NOT NULL,
    tax_amount NUMERIC(12,2) NOT NULL,
    difal_amount NUMERIC(12,2) NOT NULL,
    total_cmv NUMERIC(12,2) NOT NULL,
    net_profit NUMERIC(12,2) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(tenant_id, external_order_id)
);

CREATE TABLE order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    quantity INTEGER NOT NULL,
    unit_price NUMERIC(12,2) NOT NULL,
    unit_cmv NUMERIC(12,2) NOT NULL
);

CREATE TABLE competitor_listings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    channel_code VARCHAR(50) NOT NULL,
    competitor_seller VARCHAR(120),
    competitor_price NUMERIC(12,2) NOT NULL,
    is_full_shipping BOOLEAN DEFAULT FALSE,
    last_checked_at TIMESTAMPTZ DEFAULT NOW()
);
