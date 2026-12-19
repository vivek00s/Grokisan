package com.kisanfarm.service;

import com.kisanfarm.dao.OrderDao;
import com.kisanfarm.dao.OrderShipmentDao;
import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.dao.SellerDao;
import com.kisanfarm.dao.UserDao;
import com.kisanfarm.model.Order;
import com.kisanfarm.model.OrderItem;
import com.kisanfarm.model.OrderShipment;
import com.kisanfarm.model.Product;
import com.kisanfarm.model.Seller;
import com.kisanfarm.model.User;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Orchestrates post-order fulfillment: splits multi-seller orders into
 * warehouse shipments using real product weights & dimensions, registers seller
 * pickup addresses with Shiprocket, handles full fulfillment lifecycle actions
 * (dispatch, pickup, label, manifest, invoice, cancel), serves live tracking
 * timelines backed by {@code shipment_events}, and processes courier webhooks.
 */
@Service
public class ShipmentService {

    private static final Logger log = LoggerFactory.getLogger(ShipmentService.class);
    private static final Pattern INDIAN_PINCODE_PATTERN = Pattern.compile("^[1-9][0-9]{5}$");
    private static final Pattern EMBEDDED_PINCODE_PATTERN = Pattern.compile("\\b([1-9][0-9]{5})\\b");
    private static final DateTimeFormatter SR_ORDER_DATE_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss").withZone(ZoneId.of("Asia/Kolkata"));
    private static final BigDecimal DEFAULT_DIM_CM = new BigDecimal("10");

    private final OrderDao orderDao;
    private final OrderShipmentDao shipmentDao;
    private final ProductDao productDao;
    private final SellerDao sellerDao;
    private final UserDao userDao;
    private final DeliveryProvider deliveryProvider;

    private final boolean autoDispatch;
    private final String defaultPickupPincode;
    private final String defaultPickupLocation;
    private final BigDecimal defaultWeightKg;
    private final String webhookSecret;

    public ShipmentService(
            OrderDao orderDao,
            OrderShipmentDao shipmentDao,
            ProductDao productDao,
            SellerDao sellerDao,
            UserDao userDao,
            DeliveryProvider deliveryProvider,
            @Value("${kisanfarm.delivery.auto-dispatch:true}") boolean autoDispatch,
            @Value("${kisanfarm.delivery.default-pickup-pincode:411001}") String defaultPickupPincode,
            @Value("${kisanfarm.delivery.default-pickup-location:Primary}") String defaultPickupLocation,
            @Value("${kisanfarm.delivery.default-weight-kg:0.5}") BigDecimal defaultWeightKg,
            @Value("${kisanfarm.delivery.webhook-secret:}") String webhookSecret) {
        this.orderDao = orderDao;
        this.shipmentDao = shipmentDao;
        this.productDao = productDao;
        this.sellerDao = sellerDao;
        this.userDao = userDao;
        this.deliveryProvider = deliveryProvider;
        this.autoDispatch = autoDispatch;
        this.defaultPickupPincode = defaultPickupPincode;
        this.defaultPickupLocation = defaultPickupLocation;
        this.defaultWeightKg = defaultWeightKg != null && defaultWeightKg.signum() > 0
                ? defaultWeightKg : new BigDecimal("0.5");
        this.webhookSecret = webhookSecret == null ? "" : webhookSecret.trim();
    }

    public record TrackedItem(
            Long productId,
            String productName,
            String imageUrl,
            int quantity,
            BigDecimal unitPrice,
            BigDecimal lineTotal
    ) {}

    public record ShipmentTrackingView(
            String packageNumber,
            Long sellerId,
            String sellerName,
            String pickupPincode,
            String deliveryStatus,
            int stageIndex,
            String courierName,
            String awbCode,
            String estimatedDeliveryDate,
            String trackingUrl,
            String labelUrl,
            String manifestUrl,
            String invoiceUrl,
            String pickupScheduledAt,
            BigDecimal weightKg,
            String lastLocation,
            String lastActivity,
            String lastEventAt,
            String dispatchError,
            List<TrackedItem> items,
            List<DeliveryProvider.TrackingActivity> activities
    ) {}

    public record OrderTrackingResponse(
            String orderNumber,
            String orderStatus,
            String paymentStatus,
            String paymentMethod,
            BigDecimal subtotal,
            BigDecimal deliveryCharge,
            BigDecimal totalAmount,
            String createdAt,
            String deliveryProvider,
            Map<String, String> address,
            List<ShipmentTrackingView> shipments
    ) {
        public Map<String, String> getShippingAddress() {
            return address;
        }
    }

    public record ShipmentSummaryView(
            Long id,
            String orderNumber,
            String packageNumber,
            Long sellerId,
            String sellerName,
            String paymentMethod,
            String paymentStatus,
            String customerName,
            String customerCity,
            String customerPincode,
            String pickupPincode,
            String pickupLocation,
            Long shiprocketOrderId,
            Long shipmentId,
            String awbCode,
            String courierName,
            String deliveryStatus,
            String estimatedDeliveryDate,
            String trackingUrl,
            String labelUrl,
            String manifestUrl,
            String invoiceUrl,
            String pickupScheduledAt,
            BigDecimal weightKg,
            BigDecimal lengthCm,
            BigDecimal breadthCm,
            BigDecimal heightCm,
            String dispatchError,
            String cancelReason,
            String lastActivity,
            String createdAt,
            List<TrackedItem> items
    ) {}

    /**
     * Creates one shipment record per seller/warehouse in the order and
     * dispatches it through {@link DeliveryProvider}. Never throws on courier
     * failure so paid/COD orders are never rolled back.
     */
    public void createShipmentsForConfirmedOrder(Order order, List<OrderItem> items) {
        if (order == null || order.getId() == null || items == null || items.isEmpty()) {
            return;
        }
        List<OrderShipment> existing = shipmentDao.findByOrderId(order.getId());
        if (!existing.isEmpty()) {
            return; // Idempotent guard
        }

        Map<Long, Product> productCache = new HashMap<>();
        Map<String, List<OrderItem>> grouped = new LinkedHashMap<>();
        for (OrderItem item : items) {
            Product product = productDao.findById(item.getProductId()).orElse(null);
            if (product != null) {
                productCache.put(item.getProductId(), product);
            }
            Long sellerId = product != null ? product.getSellerId() : null;
            String groupKey = sellerId == null ? "ADMIN" : "SELLER:" + sellerId;
            grouped.computeIfAbsent(groupKey, k -> new ArrayList<>()).add(item);
        }

        int totalGroups = grouped.size();
        int idx = 1;
        for (Map.Entry<String, List<OrderItem>> entry : grouped.entrySet()) {
            List<OrderItem> groupItems = entry.getValue();
            Product firstProduct = productCache.get(groupItems.get(0).getProductId());
            Long sellerId = firstProduct != null ? firstProduct.getSellerId() : null;
            Seller seller = sellerId != null ? sellerDao.findById(sellerId).orElse(null) : null;

            String pkgNumber = totalGroups == 1
                    ? order.getOrderNumber()
                    : order.getOrderNumber() + "-S" + idx;
            idx++;

            PackageMetrics metrics = computePackageMetrics(groupItems, productCache);
            String pickupLocation = resolveSellerPickupLocation(sellerId, seller);
            String pickupPincode = resolveSellerPickupPincode(seller);

            OrderShipment s = new OrderShipment();
            s.setOrderId(order.getId());
            s.setPackageNumber(pkgNumber);
            s.setSellerId(sellerId);
            s.setPickupPincode(pickupPincode);
            s.setPickupLocation(pickupLocation);
            s.setWeightKg(metrics.weightKg());
            s.setLengthCm(metrics.lengthCm());
            s.setBreadthCm(metrics.breadthCm());
            s.setHeightCm(metrics.heightCm());
            s.setDeliveryStatus("CONFIRMED");
            s.setLastActivity("Order confirmed and received by seller");
            s.setLastLocation(seller != null && seller.getBusinessName() != null
                    ? seller.getBusinessName() : "GrowKisan Fulfillment Center");

            Long savedId = shipmentDao.save(s);
            s.setId(savedId);

            shipmentDao.recordEvent(
                    savedId,
                    "CONFIRMED",
                    "Order confirmed and queued for dispatch",
                    s.getLastLocation(),
                    SR_ORDER_DATE_FMT.format(order.getCreatedAt() != null ? order.getCreatedAt() : Instant.now()),
                    "SYSTEM"
            );

            for (OrderItem oi : groupItems) {
                if (oi.getId() != null && savedId != null) {
                    shipmentDao.linkOrderItemToShipment(oi.getId(), savedId, sellerId);
                }
            }

            if (autoDispatch) {
                dispatchSingleShipment(order, s, groupItems, productCache);
            }
        }
    }

    /** Registers a seller's pickup location with the active delivery provider (never throws). */
    public DeliveryProvider.PickupLocationResult registerSellerPickupLocation(Long sellerId) {
        Seller seller = sellerDao.findById(sellerId)
                .orElseThrow(() -> new IllegalArgumentException("Seller not found: " + sellerId));

        String nickname = resolveSellerPickupLocation(sellerId, seller);
        String pincode = resolveSellerPickupPincode(seller);
        String address = !isBlank(seller.getPickupAddress()) ? seller.getPickupAddress() : seller.getBusinessAddress();
        String phone = !isBlank(seller.getPickupPhone()) ? seller.getPickupPhone() : seller.getPhone();
        String city = !isBlank(seller.getPickupCity()) ? seller.getPickupCity() : "Unknown";
        String state = !isBlank(seller.getPickupState()) ? seller.getPickupState() : "India";

        if (isBlank(address) || isBlank(pincode) || isBlank(phone)) {
            String err = "Incomplete pickup address, pincode, or phone number.";
            sellerDao.updatePickupRegistration(sellerId, nickname, false, err);
            return new DeliveryProvider.PickupLocationResult(false, nickname, err);
        }

        DeliveryProvider.PickupLocationResult res = deliveryProvider.registerPickupLocation(
                new DeliveryProvider.PickupLocationRequest(
                        nickname,
                        !isBlank(seller.getBusinessName()) ? seller.getBusinessName() : seller.getOwnerName(),
                        seller.getEmail(),
                        phone.replaceAll("\\D", ""),
                        address,
                        city,
                        state,
                        pincode
                )
        );

        sellerDao.updatePickupRegistration(
                sellerId,
                nickname,
                res.registered(),
                res.registered() ? null : res.message()
        );
        return res;
    }

    /** Retries courier dispatch for any pending shipments on an order (optionally scoped to a seller). */
    public OrderTrackingResponse retryDispatch(String orderNumber) {
        return retryDispatch(orderNumber, null);
    }

    public OrderTrackingResponse retryDispatch(String orderNumber, Long sellerScopeId) {
        Order order = orderDao.findByOrderNumber(orderNumber)
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderNumber));
        List<OrderItem> items = orderDao.findItems(order.getId());
        List<OrderShipment> shipments = shipmentDao.findByOrderId(order.getId());

        if (shipments.isEmpty() && canCreateShipmentForOrder(order)) {
            if (sellerScopeId != null) {
                throw new SecurityException("Only admin can initialize shipments for this order.");
            }
            createShipmentsForConfirmedOrder(order, items);
        } else {
            Map<Long, Product> productCache = new HashMap<>();
            for (OrderItem oi : items) {
                productDao.findById(oi.getProductId()).ifPresent(p -> productCache.put(oi.getProductId(), p));
            }
            Map<Long, Long> itemLinks = shipmentDao.findItemShipmentLinks(order.getId());
            for (OrderShipment s : shipments) {
                if (sellerScopeId != null && !sellerScopeId.equals(s.getSellerId())) continue;
                if ("CANCELLED".equalsIgnoreCase(s.getDeliveryStatus())) continue;
                if (s.getAwbCode() == null || s.getAwbCode().isBlank()) {
                    List<OrderItem> pkgItems = filterItemsForShipment(items, s, itemLinks, productCache);
                    dispatchSingleShipment(order, s, pkgItems, productCache);
                }
            }
        }
        return getOrderTracking(orderNumber, sellerScopeId);
    }

    public ShipmentSummaryView retryDispatchForPackage(String packageNumber, Long sellerScopeId) {
        OrderShipment s = requireAccessibleShipment(packageNumber, sellerScopeId);
        if ("CANCELLED".equalsIgnoreCase(s.getDeliveryStatus())) {
            throw new IllegalArgumentException("Cancelled shipment cannot be dispatched.");
        }
        Order order = orderDao.findById(s.getOrderId())
                .orElseThrow(() -> new IllegalArgumentException("Order not found for shipment."));
        List<OrderItem> items = orderDao.findItems(order.getId());
        Map<Long, Long> itemLinks = shipmentDao.findItemShipmentLinks(order.getId());
        Map<Long, Product> productCache = loadProducts(items);
        List<OrderItem> pkgItems = filterItemsForShipment(items, s, itemLinks, productCache);
        dispatchSingleShipment(order, s, pkgItems, productCache);
        return toSummaryView(shipmentDao.findById(s.getId()).orElse(s), order, pkgItems, productCache);
    }

    public ShipmentSummaryView schedulePickup(String packageNumber, Long sellerScopeId) {
        OrderShipment s = requireAccessibleShipment(packageNumber, sellerScopeId);
        if ("CANCELLED".equalsIgnoreCase(s.getDeliveryStatus())) {
            throw new IllegalArgumentException("Cannot schedule pickup for a cancelled shipment.");
        }
        if (s.getShipmentId() == null) {
            throw new IllegalArgumentException("Shipment must be dispatched before scheduling pickup.");
        }
        DeliveryProvider.SchedulePickupResult res = deliveryProvider.schedulePickup(s.getShipmentId());
        if (!res.scheduled()) {
            throw new DeliveryProvider.DeliveryServiceException(
                    res.message() != null ? res.message() : "Could not schedule pickup.");
        }
        String when = !isBlank(res.pickupDate()) ? res.pickupDate() : SR_ORDER_DATE_FMT.format(Instant.now());
        shipmentDao.updatePickupScheduled(s.getId(), when, "READY_TO_SHIP");
        shipmentDao.recordEvent(s.getId(), "READY_TO_SHIP",
                "Courier pickup scheduled for " + when, s.getLastLocation(), when, "FULFILLMENT");
        return loadSummary(s.getId());
    }

    public ShipmentSummaryView generateLabel(String packageNumber, Long sellerScopeId) {
        OrderShipment s = requireAccessibleShipment(packageNumber, sellerScopeId);
        if (s.getShipmentId() == null) {
            throw new IllegalArgumentException("Shipment must be dispatched before generating a label.");
        }
        DeliveryProvider.DocumentResult res = deliveryProvider.generateLabel(s.getShipmentId());
        if (!res.generated() || isBlank(res.url())) {
            throw new DeliveryProvider.DeliveryServiceException(
                    res.message() != null ? res.message() : "Could not generate shipping label.");
        }
        shipmentDao.updateLabelUrl(s.getId(), res.url());
        shipmentDao.recordEvent(s.getId(), s.getDeliveryStatus(),
                "Shipping label generated", s.getLastLocation(), SR_ORDER_DATE_FMT.format(Instant.now()), "FULFILLMENT");
        return loadSummary(s.getId());
    }

    public ShipmentSummaryView generateManifest(String packageNumber, Long sellerScopeId) {
        OrderShipment s = requireAccessibleShipment(packageNumber, sellerScopeId);
        if (s.getShipmentId() == null) {
            throw new IllegalArgumentException("Shipment must be dispatched before generating a manifest.");
        }
        DeliveryProvider.DocumentResult res = deliveryProvider.generateManifest(s.getShipmentId());
        if (!res.generated() || isBlank(res.url())) {
            throw new DeliveryProvider.DeliveryServiceException(
                    res.message() != null ? res.message() : "Could not generate manifest.");
        }
        shipmentDao.updateManifestUrl(s.getId(), res.url());
        shipmentDao.recordEvent(s.getId(), s.getDeliveryStatus(),
                "Courier manifest generated", s.getLastLocation(), SR_ORDER_DATE_FMT.format(Instant.now()), "FULFILLMENT");
        return loadSummary(s.getId());
    }

    public ShipmentSummaryView generateInvoice(String packageNumber, Long sellerScopeId) {
        OrderShipment s = requireAccessibleShipment(packageNumber, sellerScopeId);
        if (s.getShiprocketOrderId() == null) {
            throw new IllegalArgumentException("Shipment must be created with the courier before generating an invoice.");
        }
        DeliveryProvider.DocumentResult res = deliveryProvider.generateInvoice(s.getShiprocketOrderId());
        if (!res.generated() || isBlank(res.url())) {
            throw new DeliveryProvider.DeliveryServiceException(
                    res.message() != null ? res.message() : "Could not generate invoice.");
        }
        shipmentDao.updateInvoiceUrl(s.getId(), res.url());
        shipmentDao.recordEvent(s.getId(), s.getDeliveryStatus(),
                "Shipping invoice generated", s.getLastLocation(), SR_ORDER_DATE_FMT.format(Instant.now()), "FULFILLMENT");
        return loadSummary(s.getId());
    }

    public ShipmentSummaryView cancelShipment(String packageNumber, String reason, Long sellerScopeId) {
        OrderShipment s = requireAccessibleShipment(packageNumber, sellerScopeId);
        String st = s.getDeliveryStatus() != null ? s.getDeliveryStatus().toUpperCase() : "";
        if ("DELIVERED".equals(st) || "IN_TRANSIT".equals(st) || "OUT_FOR_DELIVERY".equals(st)) {
            throw new IllegalArgumentException("Cannot cancel a shipment that is already " + st.replace('_', ' ') + ".");
        }
        if ("CANCELLED".equals(st)) {
            return loadSummary(s.getId());
        }
        if (s.getShiprocketOrderId() != null || !isBlank(s.getAwbCode())) {
            DeliveryProvider.CancelResult res = deliveryProvider.cancelShipment(s.getShiprocketOrderId(), s.getAwbCode());
            if (!res.cancelled()) {
                throw new DeliveryProvider.DeliveryServiceException(
                        res.message() != null ? res.message() : "Could not cancel shipment with courier.");
            }
        }
        shipmentDao.markCancelled(s.getId(), reason);
        shipmentDao.recordEvent(s.getId(), "CANCELLED",
                !isBlank(reason) ? "Shipment cancelled: " + reason : "Shipment cancelled",
                s.getLastLocation(), SR_ORDER_DATE_FMT.format(Instant.now()), "FULFILLMENT");

        orderDao.findById(s.getOrderId()).ifPresent(this::rollupFromDatabase);
        return loadSummary(s.getId());
    }

    public List<ShipmentSummaryView> listAllShipments() {
        return shipmentDao.findAll().stream()
                .map(this::buildSummaryView)
                .toList();
    }

    public List<ShipmentSummaryView> listSellerShipments(Long sellerId) {
        return shipmentDao.findBySellerId(sellerId).stream()
                .map(this::buildSummaryView)
                .toList();
    }

    public boolean orderBelongsToMobile(String orderNumber, String mobile) {
        if (isBlank(orderNumber) || isBlank(mobile)) return false;
        String norm = normalizeMobile(mobile);
        return orderDao.findByOrderNumber(orderNumber.trim())
                .map(o -> norm.equals(normalizeMobile(o.getUserMobile()))
                        || norm.equals(normalizeMobile(o.getShipContactMobile())))
                .orElse(false);
    }

    public boolean orderBelongsToSeller(String orderNumber, Long sellerId) {
        if (isBlank(orderNumber) || sellerId == null) return false;
        return orderDao.findByOrderNumber(orderNumber.trim())
                .map(o -> shipmentDao.findByOrderId(o.getId()).stream()
                        .anyMatch(s -> sellerId.equals(s.getSellerId())))
                .orElse(false);
    }

    /** Returns full order details + per-shipment live courier tracking timeline. */
    public OrderTrackingResponse getOrderTracking(String orderNumber) {
        return getOrderTracking(orderNumber, null);
    }

    public OrderTrackingResponse getOrderTracking(String orderNumber, Long sellerScopeId) {
        String cleanNumber = orderNumber == null ? "" : orderNumber.trim();
        Order order = orderDao.findByOrderNumber(cleanNumber)
                .orElseThrow(() -> new IllegalArgumentException("Order not found."));

        List<OrderItem> items = orderDao.findItems(order.getId());
        List<OrderShipment> shipments = shipmentDao.findByOrderId(order.getId());
        Map<Long, Long> itemLinks = shipmentDao.findItemShipmentLinks(order.getId());
        Map<Long, Product> productCache = loadProducts(items);

        List<ShipmentTrackingView> views = new ArrayList<>();
        if (shipments.isEmpty()) {
            String fallbackStatus = DeliveryProvider.normalizeStatus(order.getStatus());
            views.add(new ShipmentTrackingView(
                    order.getOrderNumber(),
                    null,
                    "GrowKisan Warehouse",
                    defaultPickupPincode,
                    fallbackStatus,
                    statusToStageIndex(fallbackStatus),
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    "Order " + fallbackStatus.toLowerCase().replace('_', ' '),
                    order.getCreatedAt() != null ? order.getCreatedAt().toString() : null,
                    null,
                    toTrackedItems(items, productCache),
                    buildFallbackActivities(fallbackStatus,
                            order.getCreatedAt() != null ? order.getCreatedAt().toString() : null,
                            "GrowKisan Fulfillment")
            ));
        } else {
            for (OrderShipment s : shipments) {
                if (sellerScopeId != null && !sellerScopeId.equals(s.getSellerId())) continue;
                List<OrderItem> pkgItems = filterItemsForShipment(items, s, itemLinks, productCache);
                views.add(buildShipmentTrackingView(s, pkgItems, productCache));
            }
            if (sellerScopeId == null) {
                rollupMasterOrderStatus(order, views);
            }
        }

        Map<String, String> addr = new LinkedHashMap<>();
        addr.put("name", order.getShipContactName());
        addr.put("mobile", order.getShipContactMobile());
        addr.put("line1", order.getShipLine1());
        addr.put("line2", order.getShipLine2());
        addr.put("city", order.getShipCity());
        addr.put("state", order.getShipState());
        addr.put("pincode", order.getShipPincode());

        return new OrderTrackingResponse(
                order.getOrderNumber(),
                order.getStatus(),
                order.getPaymentStatus(),
                order.getPaymentMethod(),
                order.getSubtotal(),
                order.getDeliveryCharge(),
                order.getTotalAmount(),
                order.getCreatedAt() != null ? order.getCreatedAt().toString() : null,
                deliveryProvider.name(),
                addr,
                views
        );
    }

    /** Processes real-time courier status webhooks (e.g. from Shiprocket). */
    public void handleWebhook(String apiKeyHeader, Map<String, Object> payload) {
        if ("shiprocket".equalsIgnoreCase(deliveryProvider.name()) && webhookSecret.isEmpty()) {
            throw new SecurityException("Webhook secret is not configured.");
        }
        if (!webhookSecret.isEmpty() && !constantTimeEquals(webhookSecret, apiKeyHeader)) {
            throw new SecurityException("Invalid webhook secret.");
        }
        if (payload == null || payload.isEmpty()) {
            return;
        }

        String awb = str(payload.get("awb"));
        Long srOrderId = parseLongSafe(payload.get("order_id"));

        Optional<OrderShipment> targetOpt = Optional.empty();
        if (awb != null) {
            targetOpt = shipmentDao.findByAwbCode(awb);
        }
        if (targetOpt.isEmpty() && srOrderId != null) {
            targetOpt = shipmentDao.findByShiprocketOrderId(srOrderId);
        }
        if (targetOpt.isEmpty()) {
            log.debug("Webhook ignored: no matching shipment for awb={}, order_id={}", awb, srOrderId);
            return;
        }

        OrderShipment shipment = targetOpt.get();
        String rawStatus = str(payload.get("current_status"));
        if (rawStatus == null) rawStatus = str(payload.get("shipment_status"));
        String normalizedStatus = DeliveryProvider.normalizeStatus(rawStatus);

        String lastLocation = null;
        String lastActivity = null;
        String lastEventAt = str(payload.get("current_timestamp"));
        String etd = str(payload.get("etd"));
        String trackUrl = str(payload.get("track_url"));

        Object rawScans = payload.get("scans");
        if (rawScans instanceof List<?> scans && !scans.isEmpty() && scans.get(0) instanceof Map<?, ?> topScan) {
            lastLocation = str(topScan.get("location"));
            lastActivity = str(topScan.get("activity"));
            if (str(topScan.get("date")) != null) {
                lastEventAt = str(topScan.get("date"));
            }
        }
        if (lastActivity == null) {
            lastActivity = rawStatus;
        }

        shipmentDao.updateTrackingSnapshot(
                shipment.getId(),
                normalizedStatus,
                lastLocation,
                lastActivity,
                lastEventAt,
                trackUrl,
                etd
        );
        shipmentDao.recordEvent(shipment.getId(), normalizedStatus, lastActivity, lastLocation, lastEventAt, "WEBHOOK");

        orderDao.findById(shipment.getOrderId()).ifPresent(this::rollupFromDatabase);
    }

    private void dispatchSingleShipment(
            Order order,
            OrderShipment shipment,
            List<OrderItem> groupItems,
            Map<Long, Product> productCache) {
        try {
            String buyerEmail = resolveBuyerEmail(order.getUserMobile());
            BigDecimal subTotal = BigDecimal.ZERO;
            List<DeliveryProvider.CreateShipmentItem> srItems = new ArrayList<>();

            for (OrderItem oi : groupItems) {
                Product p = productCache.get(oi.getProductId());
                String sku = p != null && p.getSku() != null ? p.getSku() : "GK-" + oi.getProductId();
                srItems.add(new DeliveryProvider.CreateShipmentItem(
                        oi.getProductName(), sku, oi.getQuantity(), oi.getUnitPrice()));
                if (oi.getLineTotal() != null) {
                    subTotal = subTotal.add(oi.getLineTotal());
                }
            }

            PackageMetrics metrics = computePackageMetrics(groupItems, productCache);
            String orderDate = SR_ORDER_DATE_FMT.format(
                    order.getCreatedAt() != null ? order.getCreatedAt() : Instant.now());

            DeliveryProvider.ShipmentResult res = deliveryProvider.createShipment(
                    new DeliveryProvider.CreateShipmentRequest(
                            shipment.getPackageNumber(),
                            orderDate,
                            shipment.getPickupLocation(),
                            order.getShipContactName(),
                            order.getShipLine1(),
                            order.getShipLine2(),
                            order.getShipCity(),
                            order.getShipState(),
                            order.getShipPincode(),
                            buyerEmail,
                            order.getShipContactMobile(),
                            "COD".equalsIgnoreCase(order.getPaymentMethod()),
                            subTotal,
                            metrics.weightKg(),
                            metrics.lengthCm(),
                            metrics.breadthCm(),
                            metrics.heightCm(),
                            srItems
                    )
            );

            String nextStatus = res.status() != null ? res.status() : "CONFIRMED";
            shipmentDao.updateDispatchResult(
                    shipment.getId(),
                    res.shiprocketOrderId(),
                    res.shipmentId(),
                    res.awbCode(),
                    res.courierName(),
                    nextStatus,
                    res.trackingUrl(),
                    res.estimatedDeliveryDate(),
                    res.errorMessage()
            );

            String eventMsg = res.awbCode() != null
                    ? "AWB assigned (" + res.awbCode() + ")" + (res.courierName() != null ? " via " + res.courierName() : "")
                    : (res.errorMessage() != null ? res.errorMessage() : "Shipment dispatch initiated");
            shipmentDao.recordEvent(shipment.getId(), nextStatus, eventMsg, shipment.getLastLocation(), orderDate, "PROVIDER");
        } catch (Exception ex) {
            log.warn("Shipment dispatch failed for {}: {}", shipment.getPackageNumber(), ex.getMessage());
            shipmentDao.updateDispatchResult(
                    shipment.getId(),
                    shipment.getShiprocketOrderId(),
                    shipment.getShipmentId(),
                    shipment.getAwbCode(),
                    shipment.getCourierName(),
                    "CONFIRMED",
                    shipment.getTrackingUrl(),
                    shipment.getEstimatedDeliveryDate(),
                    ex.getMessage()
            );
        }
    }

    private ShipmentTrackingView buildShipmentTrackingView(
            OrderShipment s, List<OrderItem> pkgItems, Map<Long, Product> productCache) {
        String status = s.getDeliveryStatus() != null ? s.getDeliveryStatus() : "CONFIRMED";
        String courier = s.getCourierName();
        String eta = s.getEstimatedDeliveryDate();
        String trackingUrl = s.getTrackingUrl();
        String lastLoc = s.getLastLocation();
        String lastAct = s.getLastActivity();
        String lastAt = s.getLastEventAt();
        List<DeliveryProvider.TrackingActivity> activities = new ArrayList<>();

        boolean terminal = "DELIVERED".equalsIgnoreCase(status) || "CANCELLED".equalsIgnoreCase(status);
        if (!terminal && ((s.getAwbCode() != null && !s.getAwbCode().isBlank()) || s.getShipmentId() != null)) {
            DeliveryProvider.TrackingResult live = deliveryProvider.trackShipment(s.getAwbCode(), s.getShipmentId());
            if (live != null && live.found()) {
                if (live.currentStatus() != null) status = live.currentStatus();
                if (live.courierName() != null) courier = live.courierName();
                if (live.estimatedDeliveryDate() != null) eta = live.estimatedDeliveryDate();
                if (live.trackingUrl() != null) trackingUrl = live.trackingUrl();
                if (live.activities() != null && !live.activities().isEmpty()) {
                    activities.addAll(live.activities());
                    DeliveryProvider.TrackingActivity top = activities.get(0);
                    if (top.location() != null) lastLoc = top.location();
                    if (top.activity() != null) lastAct = top.activity();
                    if (top.timestamp() != null) lastAt = top.timestamp();
                }
                shipmentDao.updateTrackingSnapshot(s.getId(), status, lastLoc, lastAct, lastAt, trackingUrl, eta);
            }
        }

        if (activities.isEmpty()) {
            List<OrderShipmentDao.ShipmentEvent> storedEvents = shipmentDao.findEventsByShipmentId(s.getId());
            if (storedEvents != null && !storedEvents.isEmpty()) {
                for (OrderShipmentDao.ShipmentEvent ev : storedEvents) {
                    activities.add(new DeliveryProvider.TrackingActivity(
                            ev.eventAt() != null ? ev.eventAt() : (ev.createdAt() != null ? ev.createdAt().toString() : ""),
                            ev.status(),
                            ev.activity(),
                            ev.location()
                    ));
                }
            }
        }

        if (activities.isEmpty()) {
            activities = buildFallbackActivities(status, lastAt, lastLoc);
        }

        String sellerName = resolveSellerName(s.getSellerId());
        return new ShipmentTrackingView(
                s.getPackageNumber(),
                s.getSellerId(),
                sellerName,
                s.getPickupPincode(),
                status,
                statusToStageIndex(status),
                courier,
                s.getAwbCode(),
                eta,
                trackingUrl,
                s.getLabelUrl(),
                s.getManifestUrl(),
                s.getInvoiceUrl(),
                s.getPickupScheduledAt(),
                s.getWeightKg(),
                lastLoc,
                lastAct,
                lastAt,
                s.getDispatchError(),
                toTrackedItems(pkgItems, productCache),
                activities
        );
    }

    private ShipmentSummaryView loadSummary(Long shipmentId) {
        OrderShipment s = shipmentDao.findById(shipmentId)
                .orElseThrow(() -> new IllegalArgumentException("Shipment not found."));
        return buildSummaryView(s);
    }

    private ShipmentSummaryView buildSummaryView(OrderShipment s) {
        Order order = orderDao.findById(s.getOrderId()).orElse(null);
        List<OrderItem> pkgItems = List.of();
        Map<Long, Product> productCache = Map.of();
        if (order != null) {
            List<OrderItem> allItems = orderDao.findItems(order.getId());
            Map<Long, Long> itemLinks = shipmentDao.findItemShipmentLinks(order.getId());
            productCache = loadProducts(allItems);
            pkgItems = filterItemsForShipment(allItems, s, itemLinks, productCache);
        }
        return toSummaryView(s, order, pkgItems, productCache);
    }

    private ShipmentSummaryView toSummaryView(OrderShipment s, Order order, List<OrderItem> pkgItems, Map<Long, Product> productCache) {
        return new ShipmentSummaryView(
                s.getId(),
                order != null ? order.getOrderNumber() : null,
                s.getPackageNumber(),
                s.getSellerId(),
                resolveSellerName(s.getSellerId()),
                order != null ? order.getPaymentMethod() : null,
                order != null ? order.getPaymentStatus() : null,
                order != null ? order.getShipContactName() : null,
                order != null ? order.getShipCity() : null,
                order != null ? order.getShipPincode() : null,
                s.getPickupPincode(),
                s.getPickupLocation(),
                s.getShiprocketOrderId(),
                s.getShipmentId(),
                s.getAwbCode(),
                s.getCourierName(),
                s.getDeliveryStatus(),
                s.getEstimatedDeliveryDate(),
                s.getTrackingUrl(),
                s.getLabelUrl(),
                s.getManifestUrl(),
                s.getInvoiceUrl(),
                s.getPickupScheduledAt(),
                s.getWeightKg(),
                s.getLengthCm(),
                s.getBreadthCm(),
                s.getHeightCm(),
                s.getDispatchError(),
                s.getCancelReason(),
                s.getLastActivity(),
                s.getCreatedAt() != null ? s.getCreatedAt().toString() : null,
                toTrackedItems(pkgItems, productCache)
        );
    }

    private OrderShipment requireAccessibleShipment(String packageNumber, Long sellerScopeId) {
        OrderShipment s = shipmentDao.findByPackageNumber(packageNumber)
                .orElseThrow(() -> new IllegalArgumentException("Shipment not found: " + packageNumber));
        if (sellerScopeId != null && !sellerScopeId.equals(s.getSellerId())) {
            throw new SecurityException("You can only manage your own shipments.");
        }
        return s;
    }

    private void rollupFromDatabase(Order order) {
        List<OrderShipment> all = shipmentDao.findByOrderId(order.getId());
        List<ShipmentTrackingView> views = all.stream()
                .map(s -> new ShipmentTrackingView(
                        s.getPackageNumber(), s.getSellerId(), null, s.getPickupPincode(),
                        s.getDeliveryStatus(), statusToStageIndex(s.getDeliveryStatus()),
                        s.getCourierName(), s.getAwbCode(), s.getEstimatedDeliveryDate(),
                        s.getTrackingUrl(), s.getLabelUrl(), s.getManifestUrl(),
                        s.getInvoiceUrl(), s.getPickupScheduledAt(), s.getWeightKg(),
                        s.getLastLocation(), s.getLastActivity(),
                        s.getLastEventAt(), s.getDispatchError(), List.of(), List.of()))
                .toList();
        rollupMasterOrderStatus(order, views);
    }

    private void rollupMasterOrderStatus(Order order, List<ShipmentTrackingView> views) {
        if (views.isEmpty()) return;
        boolean allDelivered = views.stream().allMatch(v -> "DELIVERED".equals(v.deliveryStatus()));
        boolean allCancelled = views.stream().allMatch(v -> "CANCELLED".equals(v.deliveryStatus()));
        boolean anyShipped = views.stream().anyMatch(v -> {
            String st = v.deliveryStatus();
            return "PICKED_UP".equals(st) || "IN_TRANSIT".equals(st) || "OUT_FOR_DELIVERY".equals(st) || "DELIVERED".equals(st);
        });
        String nextStatus = allDelivered ? "DELIVERED"
                : (allCancelled ? "CANCELLED" : (anyShipped ? "SHIPPED" : null));
        if (nextStatus != null && !nextStatus.equals(order.getStatus())) {
            orderDao.updateStatuses(order.getId(), nextStatus, order.getPaymentStatus());
            order.setStatus(nextStatus);
        }
    }

    private record PackageMetrics(BigDecimal weightKg, BigDecimal lengthCm, BigDecimal breadthCm, BigDecimal heightCm) {}

    private PackageMetrics computePackageMetrics(List<OrderItem> groupItems, Map<Long, Product> productCache) {
        BigDecimal totalWeight = BigDecimal.ZERO;
        BigDecimal maxLength = DEFAULT_DIM_CM;
        BigDecimal maxBreadth = DEFAULT_DIM_CM;
        BigDecimal totalHeight = BigDecimal.ZERO;

        for (OrderItem oi : groupItems) {
            int qty = Math.max(1, oi.getQuantity());
            Product p = productCache.get(oi.getProductId());
            BigDecimal w = (p != null && p.getWeightKg() != null && p.getWeightKg().signum() > 0)
                    ? p.getWeightKg() : defaultWeightKg;
            totalWeight = totalWeight.add(w.multiply(BigDecimal.valueOf(qty)));

            BigDecimal l = (p != null && p.getLengthCm() != null && p.getLengthCm().signum() > 0)
                    ? p.getLengthCm() : DEFAULT_DIM_CM;
            BigDecimal b = (p != null && p.getBreadthCm() != null && p.getBreadthCm().signum() > 0)
                    ? p.getBreadthCm() : DEFAULT_DIM_CM;
            BigDecimal h = (p != null && p.getHeightCm() != null && p.getHeightCm().signum() > 0)
                    ? p.getHeightCm() : DEFAULT_DIM_CM;
            if (l.compareTo(maxLength) > 0) maxLength = l;
            if (b.compareTo(maxBreadth) > 0) maxBreadth = b;
            totalHeight = totalHeight.add(h.multiply(BigDecimal.valueOf(qty)));
        }

        if (totalWeight.signum() <= 0) totalWeight = defaultWeightKg;
        if (totalHeight.signum() <= 0) totalHeight = DEFAULT_DIM_CM;
        return new PackageMetrics(totalWeight, maxLength, maxBreadth, totalHeight);
    }

    private Map<Long, Product> loadProducts(List<OrderItem> items) {
        Map<Long, Product> productCache = new HashMap<>();
        for (OrderItem oi : items) {
            productDao.findById(oi.getProductId()).ifPresent(p -> productCache.put(oi.getProductId(), p));
        }
        return productCache;
    }

    private String resolveSellerName(Long sellerId) {
        if (sellerId == null) return "GrowKisan Store";
        return sellerDao.findById(sellerId)
                .map(s -> s.getBusinessName() != null && !s.getBusinessName().isBlank()
                        ? s.getBusinessName() : s.getOwnerName())
                .orElse("Seller #" + sellerId);
    }

    private String resolveSellerPickupLocation(Long sellerId, Seller seller) {
        if (sellerId == null) return defaultPickupLocation;
        if (seller != null && !isBlank(seller.getPickupLocation())) {
            return seller.getPickupLocation().trim();
        }
        return "seller_" + sellerId;
    }

    private String resolveSellerPickupPincode(Seller seller) {
        if (seller != null && !isBlank(seller.getPickupPincode())) {
            String clean = seller.getPickupPincode().replaceAll("\\s+", "");
            if (INDIAN_PINCODE_PATTERN.matcher(clean).matches()) {
                return clean;
            }
        }
        if (seller != null && seller.getBusinessAddress() != null) {
            Matcher matcher = EMBEDDED_PINCODE_PATTERN.matcher(seller.getBusinessAddress());
            String last = null;
            while (matcher.find()) last = matcher.group(1);
            if (last != null) return last;
        }
        return defaultPickupPincode;
    }

    private String resolveBuyerEmail(String mobile) {
        if (mobile == null || mobile.isBlank()) return "customer@kisanfarm.in";
        return userDao.findByMobile(mobile)
                .map(User::getEmail)
                .filter(e -> e != null && !e.isBlank())
                .orElse("customer@kisanfarm.in");
    }

    private static boolean canCreateShipmentForOrder(Order order) {
        return "SUCCESS".equalsIgnoreCase(order.getPaymentStatus())
                || ("COD".equalsIgnoreCase(order.getPaymentMethod())
                && "CONFIRMED".equalsIgnoreCase(order.getStatus()));
    }

    private static List<OrderItem> filterItemsForShipment(
            List<OrderItem> allItems,
            OrderShipment s,
            Map<Long, Long> itemLinks,
            Map<Long, Product> productCache) {
        List<OrderItem> matched = new ArrayList<>();
        for (OrderItem oi : allItems) {
            Long linkedShipmentId = oi.getId() != null ? itemLinks.get(oi.getId()) : null;
            if (linkedShipmentId != null) {
                if (linkedShipmentId.equals(s.getId())) {
                    matched.add(oi);
                }
            } else {
                Product p = productCache.get(oi.getProductId());
                Long itemSellerId = p != null ? p.getSellerId() : null;
                if ((itemSellerId == null && s.getSellerId() == null)
                        || (itemSellerId != null && itemSellerId.equals(s.getSellerId()))) {
                    matched.add(oi);
                }
            }
        }
        if (matched.isEmpty() && allItems != null && !allItems.isEmpty()) {
            return allItems;
        }
        return matched;
    }

    private static List<TrackedItem> toTrackedItems(List<OrderItem> items, Map<Long, Product> productCache) {
        List<TrackedItem> out = new ArrayList<>();
        for (OrderItem oi : items) {
            Product p = productCache != null ? productCache.get(oi.getProductId()) : null;
            out.add(new TrackedItem(
                    oi.getProductId(),
                    oi.getProductName(),
                    p != null ? p.getImageUrl() : null,
                    oi.getQuantity(),
                    oi.getUnitPrice(),
                    oi.getLineTotal()
            ));
        }
        return out;
    }

    /** Minimal honest fallback when no live scan or stored event exists yet. */
    private static List<DeliveryProvider.TrackingActivity> buildFallbackActivities(
            String status, String timestamp, String location) {
        String label = switch (status == null ? "CONFIRMED" : status.toUpperCase()) {
            case "DELIVERED" -> "Shipment delivered";
            case "OUT_FOR_DELIVERY" -> "Out for delivery";
            case "IN_TRANSIT" -> "Shipment in transit";
            case "PICKED_UP" -> "Picked up by courier";
            case "READY_TO_SHIP" -> "Ready to ship — awaiting courier scan";
            case "CANCELLED" -> "Shipment cancelled";
            case "RTO" -> "Return to origin in progress";
            default -> "Order confirmed and awaiting dispatch";
        };
        return List.of(new DeliveryProvider.TrackingActivity(
                timestamp != null ? timestamp : "",
                status != null ? status : "CONFIRMED",
                label,
                location != null && !location.isBlank() ? location : "GrowKisan Fulfillment"
        ));
    }

    static int statusToStageIndex(String status) {
        if (status == null) return 0;
        return switch (status) {
            case "CONFIRMED" -> 0;
            case "READY_TO_SHIP" -> 1;
            case "PICKED_UP", "IN_TRANSIT" -> 2;
            case "OUT_FOR_DELIVERY" -> 3;
            case "DELIVERED" -> 4;
            case "CANCELLED", "RTO" -> -1;
            default -> 0;
        };
    }

    private static String normalizeMobile(String mobile) {
        if (mobile == null) return "";
        String digits = mobile.replaceAll("\\D", "");
        if (digits.length() > 10) return digits.substring(digits.length() - 10);
        return digits;
    }

    private static boolean isBlank(String s) {
        return s == null || s.trim().isEmpty();
    }

    private static String str(Object o) {
        if (o == null) return null;
        String s = String.valueOf(o).trim();
        return s.isEmpty() ? null : s;
    }

    private static Long parseLongSafe(Object o) {
        if (o == null) return null;
        if (o instanceof Number n) return n.longValue();
        try {
            String raw = String.valueOf(o).trim();
            if (raw.contains("_")) {
                raw = raw.split("_")[0];
            }
            return Long.parseLong(raw);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null) return false;
        return MessageDigest.isEqual(
                a.getBytes(StandardCharsets.UTF_8),
                b.getBytes(StandardCharsets.UTF_8));
    }
}
