-- KisanFarm schema (JDBC). Grows as more features are added.

CREATE TABLE IF NOT EXISTS products (
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    sku              VARCHAR(60)  NOT NULL,
    name             VARCHAR(200) NOT NULL,
    description      TEXT,
    category_id      BIGINT,
    brand            VARCHAR(120),
    image_url        VARCHAR(500),
    price            DECIMAL(12,2) NOT NULL,
    discount_percent DECIMAL(5,2)  NOT NULL DEFAULT 0,
    rating           DECIMAL(3,2)  DEFAULT 0,
    review_count     INT           NOT NULL DEFAULT 0,
    badge            VARCHAR(30),
    status           VARCHAR(20)   NOT NULL DEFAULT 'ACTIVE',
    stock_quantity   INT           NOT NULL DEFAULT 0,
    offer_active     TINYINT(1)    NOT NULL DEFAULT 0,
    offer_label      VARCHAR(60),
    offer_price      DECIMAL(12,2),
    created_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_products_sku (sku),
    KEY idx_products_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Admin/seller accounts (username + password login, separate from buyer OTP).
CREATE TABLE IF NOT EXISTS admin_users (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(60)  NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    name          VARCHAR(120),
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_admin_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed a hardcoded admin: username = admin, password = admin123
-- password_hash is SHA-256 hex of "admin123".
INSERT INTO admin_users (username, password_hash, name)
SELECT 'admin', '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9', 'GrowKisan Admin'
WHERE NOT EXISTS (SELECT 1 FROM admin_users WHERE username = 'admin');

-- Column adds for pre-existing products tables (older DBs). These run every
-- startup; if a column already exists MySQL errors, which is ignored because
-- spring.sql.init.continue-on-error=true. Fresh DBs already have them above.
ALTER TABLE products ADD COLUMN image_url VARCHAR(500);
ALTER TABLE products ADD COLUMN stock_quantity INT NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN offer_active TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN offer_label VARCHAR(60);
ALTER TABLE products ADD COLUMN offer_price DECIMAL(12,2);

CREATE TABLE IF NOT EXISTS users (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    mobile      VARCHAR(20)  NOT NULL,
    name        VARCHAR(120),
    email       VARCHAR(160),
    role        VARCHAR(20)  NOT NULL DEFAULT 'CUSTOMER',
    active      TINYINT(1)   NOT NULL DEFAULT 1,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_users_mobile (mobile)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- OTP requests. We never store the raw OTP: with 2Factor the provider owns it
-- and we keep only its session id in provider_ref. request_ip is captured for
-- per-IP rate limiting. created_at drives per-mobile and per-IP send limits.
CREATE TABLE IF NOT EXISTS otp_requests (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    mobile        VARCHAR(20) NOT NULL,
    provider      VARCHAR(40) NOT NULL,
    provider_ref  VARCHAR(120),
    code_hash     VARCHAR(100),
    request_ip    VARCHAR(45),
    status        VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempts      INT         NOT NULL DEFAULT 0,
    expires_at    TIMESTAMP   NULL,
    created_at    TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_otp_mobile (mobile),
    KEY idx_otp_status (status),
    KEY idx_otp_mobile_created (mobile, created_at),
    KEY idx_otp_ip_created (request_ip, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Add request_ip for pre-existing DBs (ignored if it already exists because
-- spring.sql.init.continue-on-error=true).
ALTER TABLE otp_requests ADD COLUMN request_ip VARCHAR(45);

-- ===================== Cart / Checkout / Orders / Payments =====================

CREATE TABLE IF NOT EXISTS orders (
    id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_number        VARCHAR(20)  NOT NULL,
    user_mobile         VARCHAR(20),
    status              VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
    payment_status      VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
    payment_method      VARCHAR(20)  NOT NULL DEFAULT 'ONLINE',
    subtotal            DECIMAL(12,2) NOT NULL DEFAULT 0,
    discount_amount     DECIMAL(12,2) NOT NULL DEFAULT 0,
    delivery_charge     DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_amount        DECIMAL(12,2) NOT NULL DEFAULT 0,
    ship_contact_name   VARCHAR(120),
    ship_contact_mobile VARCHAR(20),
    ship_line1          VARCHAR(200),
    ship_line2          VARCHAR(200),
    ship_city           VARCHAR(100),
    ship_state          VARCHAR(100),
    ship_pincode        VARCHAR(10),
    created_at          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_orders_number (order_number),
    KEY idx_orders_mobile (user_mobile),
    KEY idx_orders_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS order_items (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id      BIGINT NOT NULL,
    product_id    BIGINT NOT NULL,
    product_name  VARCHAR(200) NOT NULL,
    unit_price    DECIMAL(12,2) NOT NULL,
    quantity      INT NOT NULL,
    line_total    DECIMAL(12,2) NOT NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_order_items_order (order_id),
    CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payments (
    id                  BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id            BIGINT NOT NULL,
    provider            VARCHAR(40) NOT NULL,
    provider_payment_id VARCHAR(120),
    provider_order_id   VARCHAR(120),
    status              VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    amount              DECIMAL(12,2) NOT NULL,
    currency            VARCHAR(3) NOT NULL DEFAULT 'INR',
    client_secret       VARCHAR(255),
    failure_reason      VARCHAR(300),
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_payments_order (order_id),
    KEY idx_payments_status (status),
    CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ===================== Seller module =====================

-- A seller application + account. Starts PENDING on registration; an admin
-- approves (ACTIVE), rejects (REJECTED), or deactivates (DEACTIVATED).
-- Sensitive IDs (Aadhaar) are stored only as the last 4 digits + a one-way
-- hash; the full number is NEVER persisted or logged. Uploaded documents are
-- referenced by a stored path/URL, never inlined.
CREATE TABLE IF NOT EXISTS sellers (
    id                   BIGINT AUTO_INCREMENT PRIMARY KEY,
    owner_name           VARCHAR(150) NOT NULL,
    email                VARCHAR(160) NOT NULL,
    phone                VARCHAR(20)  NOT NULL,
    alt_email            VARCHAR(160),
    business_name        VARCHAR(200),
    business_address     VARCHAR(400),
    -- Identity / verification (minimised: only last-4 + hash of Aadhaar).
    aadhaar_last4        VARCHAR(4),
    aadhaar_hash         VARCHAR(100),
    aadhaar_doc_url      VARCHAR(500),
    gst_number           VARCHAR(20),
    gst_doc_url          VARCHAR(500),
    license_number       VARCHAR(60),
    license_doc_url      VARCHAR(500),
    -- Lifecycle
    status               VARCHAR(20) NOT NULL DEFAULT 'PENDING',  -- PENDING|ACTIVE|DEACTIVATED|REJECTED
    verification_status  VARCHAR(20) NOT NULL DEFAULT 'UNVERIFIED', -- UNVERIFIED|VERIFIED
    reject_reason        VARCHAR(400),
    created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_sellers_email (email),
    KEY idx_sellers_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Add username/password columns to pre-existing sellers tables (older DBs).
-- Ignored if the column already exists (spring.sql.init.continue-on-error=true).
ALTER TABLE sellers ADD COLUMN username VARCHAR(60);
ALTER TABLE sellers ADD COLUMN password_hash VARCHAR(100);

-- Make username unique when present (idempotent; ignored if it already exists).
ALTER TABLE sellers ADD UNIQUE KEY uk_sellers_username (username);

-- Seed a ready-to-use ACTIVE test seller: username = seller1, password = seller123
-- password_hash is SHA-256 hex of "seller123".
INSERT INTO sellers (owner_name, username, password_hash, email, phone, business_name, status, verification_status)
SELECT 'Demo Seller', 'seller1', '2a76110d06bcc4fd437337b984131cfa82db9f792e3e2340acef9f3066b264e0',
       'seller1@kisanfarm.test', '9876500000', 'Demo Agro Store', 'ACTIVE', 'VERIFIED'
WHERE NOT EXISTS (SELECT 1 FROM sellers WHERE username = 'seller1');

-- Audit trail of admin actions on seller accounts (who changed what, when, why).
CREATE TABLE IF NOT EXISTS seller_audit (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    seller_id     BIGINT NOT NULL,
    action        VARCHAR(40) NOT NULL,       -- APPROVE|REJECT|DEACTIVATE|REACTIVATE|REGISTER
    old_status    VARCHAR(20),
    new_status    VARCHAR(20),
    reason        VARCHAR(400),
    performed_by  VARCHAR(120),               -- admin username
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_seller_audit_seller (seller_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Link products to the seller that owns them, and track per-product approval
-- so a seller's new product is not publicly visible until an admin approves it.
-- These ALTERs run every startup; "column already exists" errors are ignored
-- because spring.sql.init.continue-on-error=true (same pattern as above).
ALTER TABLE products ADD COLUMN seller_id BIGINT NULL;
ALTER TABLE products ADD COLUMN approval_status VARCHAR(20) NOT NULL DEFAULT 'APPROVED';
ALTER TABLE products ADD COLUMN category VARCHAR(100);
ALTER TABLE products ADD COLUMN subcategory VARCHAR(100);
ALTER TABLE products ADD COLUMN specifications TEXT;
ALTER TABLE products ADD COLUMN rejection_reason VARCHAR(500);
ALTER TABLE products ADD COLUMN reviewed_by VARCHAR(120);
ALTER TABLE products ADD COLUMN reviewed_at TIMESTAMP NULL;

-- Safe migration & backfill for Quality Product Assurance:
-- 1. Seller products with missing or blank images must be in PENDING status
UPDATE products
SET approval_status = 'PENDING'
WHERE seller_id IS NOT NULL
  AND (image_url IS NULL OR TRIM(image_url) = '');

-- 2. Seller products that were never reviewed by an admin must remain in PENDING status
UPDATE products
SET approval_status = 'PENDING'
WHERE seller_id IS NOT NULL
  AND (approval_status IS NULL OR (approval_status = 'APPROVED' AND reviewed_by IS NULL));
-- Existing/admin products default to APPROVED so the buyer catalog is unaffected.


-- AgriBegri requirements: Product Catalogue and Price List documents
ALTER TABLE sellers ADD COLUMN catalogue_doc_url VARCHAR(500);
ALTER TABLE sellers ADD COLUMN price_list_doc_url VARCHAR(500);

-- ===================== Order Shipments & Live Tracking =====================

CREATE TABLE IF NOT EXISTS order_shipments (
    id                      BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id                BIGINT NOT NULL,
    package_number          VARCHAR(40)  NOT NULL,
    seller_id               BIGINT NULL,
    pickup_pincode          VARCHAR(10),
    pickup_location         VARCHAR(120),
    shiprocket_order_id     BIGINT NULL,
    shipment_id             BIGINT NULL,
    awb_code                VARCHAR(80),
    courier_name            VARCHAR(120),
    delivery_status         VARCHAR(30)  NOT NULL DEFAULT 'CONFIRMED',
    estimated_delivery_date VARCHAR(60),
    tracking_url            VARCHAR(500),
    label_url               VARCHAR(500),
    last_location           VARCHAR(200),
    last_activity           VARCHAR(400),
    last_event_at           VARCHAR(60),
    dispatch_error          VARCHAR(400),
    created_at              TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_order_shipments_pkg (package_number),
    KEY idx_order_shipments_order (order_id),
    KEY idx_order_shipments_awb (awb_code),
    CONSTRAINT fk_order_shipments_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE order_items ADD COLUMN seller_id BIGINT NULL;
ALTER TABLE order_items ADD COLUMN shipment_id BIGINT NULL;

ALTER TABLE order_items ADD COLUMN image_url VARCHAR(500) NULL;
ALTER TABLE products ADD COLUMN images TEXT NULL;
ALTER TABLE products ADD COLUMN video_url VARCHAR(500);
ALTER TABLE products ADD COLUMN dosage VARCHAR(200);
ALTER TABLE products ADD COLUMN application_method VARCHAR(100);
ALTER TABLE products ADD COLUMN target_crops VARCHAR(255);
ALTER TABLE products ADD COLUMN usage_instructions TEXT;
ALTER TABLE products ADD COLUMN precautions TEXT;


-- ===================== Customer Reviews & Ratings =====================

CREATE TABLE IF NOT EXISTS product_reviews (
    id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
    product_id         BIGINT NOT NULL,
    order_id           BIGINT NULL,
    order_number       VARCHAR(30) NULL,
    user_mobile        VARCHAR(20) NULL,
    user_name          VARCHAR(120) NOT NULL,
    rating             INT NOT NULL,
    title              VARCHAR(200) NULL,
    comment            TEXT NOT NULL,
    city               VARCHAR(100) NULL,
    verified_purchase  TINYINT(1) NOT NULL DEFAULT 1,
    status             VARCHAR(20) NOT NULL DEFAULT 'APPROVED',
    created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_product_reviews_prod (product_id),
    KEY idx_product_reviews_order (order_id),
    KEY idx_product_reviews_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


-- ===================== User Addresses =====================

CREATE TABLE IF NOT EXISTS user_addresses (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_mobile     VARCHAR(20) NOT NULL,
    name            VARCHAR(120) NOT NULL,
    mobile          VARCHAR(20) NOT NULL,
    line1           VARCHAR(200) NOT NULL,
    line2           VARCHAR(200),
    city            VARCHAR(100) NOT NULL,
    state           VARCHAR(100) NOT NULL,
    pincode         VARCHAR(10) NOT NULL,
    address_type    VARCHAR(20) NOT NULL DEFAULT 'HOME',
    is_default      TINYINT(1) NOT NULL DEFAULT 0,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_user_addr_mobile (user_mobile)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS review_media (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    review_id BIGINT NOT NULL,
    content_type VARCHAR(32) NOT NULL,
    content MEDIUMBLOB NOT NULL,
    FOREIGN KEY (review_id) REFERENCES product_reviews(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS buyer_logins (
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    mobile VARCHAR(20) NOT NULL,
    expires_at DATETIME NOT NULL,
    INDEX idx_buyer_logins_expiry (expires_at)
) ENGINE=InnoDB;

ALTER TABLE review_media ADD COLUMN storage_key CHAR(36) NULL;

-- ===================== Shiprocket Production-Ready Delivery Fields =====================

-- Product weight & box dimensions (used for accurate Shiprocket rates and manifests).
ALTER TABLE products ADD COLUMN weight_kg DECIMAL(10,3) NULL;
ALTER TABLE products ADD COLUMN length_cm DECIMAL(10,2) NULL;
ALTER TABLE products ADD COLUMN breadth_cm DECIMAL(10,2) NULL;
ALTER TABLE products ADD COLUMN height_cm DECIMAL(10,2) NULL;

-- Structured seller pickup address + Shiprocket pickup registration status.
ALTER TABLE sellers ADD COLUMN pickup_location VARCHAR(60) NULL;
ALTER TABLE sellers ADD COLUMN pickup_address VARCHAR(400) NULL;
ALTER TABLE sellers ADD COLUMN pickup_city VARCHAR(100) NULL;
ALTER TABLE sellers ADD COLUMN pickup_state VARCHAR(100) NULL;
ALTER TABLE sellers ADD COLUMN pickup_pincode VARCHAR(10) NULL;
ALTER TABLE sellers ADD COLUMN pickup_phone VARCHAR(20) NULL;
ALTER TABLE sellers ADD COLUMN shiprocket_pickup_registered TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE sellers ADD COLUMN shiprocket_pickup_error VARCHAR(400) NULL;

-- Fulfillment artifacts, package dimensions, and cancellation fields on shipments.
ALTER TABLE order_shipments ADD COLUMN manifest_url VARCHAR(500) NULL;
ALTER TABLE order_shipments ADD COLUMN invoice_url VARCHAR(500) NULL;
ALTER TABLE order_shipments ADD COLUMN pickup_scheduled_at VARCHAR(60) NULL;
ALTER TABLE order_shipments ADD COLUMN weight_kg DECIMAL(10,3) NULL;
ALTER TABLE order_shipments ADD COLUMN length_cm DECIMAL(10,2) NULL;
ALTER TABLE order_shipments ADD COLUMN breadth_cm DECIMAL(10,2) NULL;
ALTER TABLE order_shipments ADD COLUMN height_cm DECIMAL(10,2) NULL;
ALTER TABLE order_shipments ADD COLUMN cancelled_at TIMESTAMP NULL;
ALTER TABLE order_shipments ADD COLUMN cancel_reason VARCHAR(300) NULL;

-- Chronological audit/tracking history for every shipment (webhooks, live polls, actions).
CREATE TABLE IF NOT EXISTS shipment_events (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    shipment_id BIGINT NOT NULL,
    status      VARCHAR(30)  NOT NULL,
    activity    VARCHAR(400) NOT NULL,
    location    VARCHAR(200),
    event_at    VARCHAR(60),
    source      VARCHAR(30)  NOT NULL DEFAULT 'SYSTEM',
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_shipment_events_ship (shipment_id, id),
    CONSTRAINT fk_shipment_events_shipment FOREIGN KEY (shipment_id) REFERENCES order_shipments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

