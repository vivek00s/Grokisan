# Shiprocket Delivery Integration

How real-time delivery, shipping charges, Cash on Delivery (COD), multi-seller
pickup registration, and shipment tracking work in GrowKisan using **Shiprocket API v2**.

The design follows the same golden rule as [`RAZORPAY.md`](RAZORPAY.md):
**credentials never leave the backend and are never committed to Git.**
In local development, `DELIVERY_PROVIDER=mock` simulates the full end-to-end
lifecycle locally without requiring a Shiprocket account. When you are ready to
go live, set the environment variables below and restart — **zero code changes**.

---

## 1. Environment Variables Required to Go Live

| Variable | Description | Default |
|---|---|---|
| `DELIVERY_PROVIDER` | `mock` (dev) or `shiprocket` (live API) | `mock` |
| `SHIPROCKET_EMAIL` | Dedicated **API User email** (must differ from primary login email) | *(empty)* |
| `SHIPROCKET_PASSWORD` | Dedicated **API User password** | *(empty)* |
| `DEFAULT_PICKUP_LOCATION` | Nickname of your default/admin warehouse registered in Shiprocket | `Primary` |
| `DEFAULT_PICKUP_PINCODE` | 6-digit pincode of your default/admin warehouse | `411001` |
| `DEFAULT_WEIGHT_KG` | Fallback weight (kg) for legacy products without `weight_kg` | `0.5` |
| `DELIVERY_AUTO_DISPATCH` | Automatically create Shiprocket order + assign AWB after order confirmation | `true` |
| `DELIVERY_WEBHOOK_SECRET` | Random secret matched against Shiprocket's `x-api-key` webhook header *(required in `shiprocket` mode)* | *(empty)* |
| `DELIVERY_CACHE_TTL_MINUTES` | Cache TTL for pincode serviceability quotes | `30` |
| `DELIVERY_TRACKING_CACHE_MINUTES` | Cache TTL for live tracking API polls | `2` |

> Free shipping is currently **disabled** (`kisanfarm.order.free-delivery-threshold=0.00` in
> `application.properties`). When you want to enable free shipping later, set that value to
> your desired threshold (e.g., `499.00`) — no frontend changes needed.

---

## 2. Step-by-Step Shiprocket Setup (When You Register Later)

1. **Create Account & Complete KYC**: Sign up at `https://app.shiprocket.in/` and complete KYC (PAN, Aadhaar, GST if applicable, bank details for COD remittance).
2. **Register Default Pickup Warehouse**: Go to **Settings → Manage Pickup Addresses → Add Pickup Address**. Use nickname `Primary` (or match `DEFAULT_PICKUP_LOCATION`) and set `DEFAULT_PICKUP_PINCODE` to match.
3. **Create a Dedicated API User**: Go to **Settings → API → Add New API User**. Use a **unique email** (not your main login email) and grant access to Orders, Couriers, Tracking, Pickup, and Settings. Save the email and password for `SHIPROCKET_EMAIL` and `SHIPROCKET_PASSWORD`.
4. **Add Wallet Balance**: Serviceability checks and ad-hoc order creation work without balance; recharge a small amount (e.g., ₹200–₹500) before testing AWB assignment (`/courier/assign/awb`).
5. **Configure Webhook**:
   - Generate a strong random string for `DELIVERY_WEBHOOK_SECRET`.
   - In Shiprocket Panel → **Settings → API → Webhooks**, set the URL to:
     `https://<your-public-https-domain>/api/delivery/webhook`
     *(The URL intentionally omits the word "shiprocket" per Shiprocket rules.)*
   - Set the webhook token / API key header to match `DELIVERY_WEBHOOK_SECRET`.
   - For local testing on `localhost:8080`, expose port 8080 using `ngrok http 8080`.

---

## 3. Running with Shiprocket (PowerShell)

```powershell
$env:DELIVERY_PROVIDER = "shiprocket"
$env:SHIPROCKET_EMAIL = "your-api-user@yourdomain.com"
$env:SHIPROCKET_PASSWORD = "your-api-user-password"
$env:DEFAULT_PICKUP_LOCATION = "Primary"
$env:DEFAULT_PICKUP_PINCODE = "411001"
$env:DELIVERY_WEBHOOK_SECRET = "replace-with-random-secret"
```

Then start your Spring Boot backend normally (from STS/Eclipse or `run-backend.ps1` in the same terminal).

---

## 4. What Happens Automatically in the App

- **Pincode Serviceability & Real Weight Pricing**: Cart & Checkout call `/api/delivery/check-cart` using each product's `weight_kg` (fallback `0.5 kg`), summing shipping per unique seller/warehouse route.
- **No Free Shipping Override**: Exact backend-verified shipping rates are shown in Cart/Checkout and stored on `orders.delivery_charge`.
- **COD & Online Orders**:
  - **COD**: Allowed only when pincode supports COD. Confirms order immediately (`COD_PENDING`), decrements stock, and creates Shiprocket shipments after commit.
  - **Online**: Confirms order after payment verification (`SUCCESS`), decrements stock, and creates Shiprocket shipments after commit.
- **Multi-Seller Pickup Registration**: Approving a seller in `/admin/sellers` auto-registers their pickup address via `POST /settings/company/addpickup` (with a **Register Pickup** / **Re-sync Pickup** retry button if needed).
- **Fulfillment Lifecycle** (`/seller/shipments` & `/admin/shipments`): Retry dispatch, schedule pickup (`POST /courier/generate/pickup`), generate shipping label (`POST /courier/generate/label`), manifest (`POST /manifests/generate`), invoice (`POST /orders/print/invoice`), and cancel (`POST /orders/cancel` + AWB cancel).
- **Live Tracking & Audit History**: Every webhook, action, and tracking scan is stored in `shipment_events`. Tracking endpoint requires buyer ownership, seller ownership, admin token, or matching order `?mobile=`.
- **Safe Webhook Security**: In `shiprocket` mode, `/api/delivery/webhook` fails closed (`401`) if `DELIVERY_WEBHOOK_SECRET` is empty or does not match `x-api-key`.
