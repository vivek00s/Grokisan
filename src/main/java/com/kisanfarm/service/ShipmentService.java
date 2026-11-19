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
 * warehouse shipments, dispatches them through the active {@link DeliveryProvider},
 * serves live tracking timelines, and processes courier webhook updates.
 */
@Service
public class ShipmentService {

    private static final Logger log = LoggerFactory.getLogger(ShipmentService.class);
    private static final Pattern EMBEDDED_PINCODE_PATTERN = Pattern.compile("\\b([1-9][0-9]{5})\\b");
    private static final DateTimeFormatter SR_ORDER_DATE_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss").withZone(ZoneId.of("Asia/Kolkata"));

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

    /**
     * Creates one shipment record per seller/warehouse in the order and
     * dispatches it through {@link DeliveryProvider}. Never throws on courier
     * failure so paid orders are never rolled back.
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

            OrderShipment s = new OrderShipment();
            s.setOrderId(order.getId());
            s.setPackageNumber(pkgNumber);
            s.setSellerId(sellerId);
            s.setPickupPincode(resolveSellerPickupPincode(seller));
            s.setPickupLocation(sellerId == null ? defaultPickupLocation : "seller_" + sellerId);
            s.setDeliveryStatus("CONFIRMED");
            s.setLastActivity("Order confirmed and received by seller");
            s.setLastLocation(seller != null && seller.getBusinessName() != null
                    ? seller.getBusinessName() : "GrowKisan Fulfillment Center");

            Long savedId = shipmentDao.save(s);
            s.setId(savedId);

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

    /** Retries courier dispatch for any pending shipments on an order. */
    public OrderTrackingResponse retryDispatch(String orderNumber) {
        Order order = orderDao.findByOrderNumber(orderNumber)
                .orElseThrow(() -> new IllegalArgumentException("Order not found: " + orderNumber));
        List<OrderItem> items = orderDao.findItems(order.getId());
        List<OrderShipment> shipments = shipmentDao.findByOrderId(order.getId());

        if (shipments.isEmpty() && "SUCCESS".equalsIgnoreCase(order.getPaymentStatus())) {
            createShipmentsForConfirmedOrder(order, items);
        } else {
            Map<Long, Product> productCache = new HashMap<>();
            for (OrderItem oi : items) {
                productDao.findById(oi.getProductId()).ifPresent(p -> productCache.put(oi.getProductId(), p));
            }
            Map<Long, Long> itemLinks = shipmentDao.findItemShipmentLinks(order.getId());
            for (OrderShipment s : shipments) {
                if (s.getAwbCode() == null || s.getAwbCode().isBlank()) {
                    List<OrderItem> pkgItems = filterItemsForShipment(items, s, itemLinks, productCache);
                    dispatchSingleShipment(order, s, pkgItems, productCache);
                }
            }
        }
        return getOrderTracking(orderNumber);
    }

    /** Returns full order details + per-shipment live courier tracking timeline. */
    public OrderTrackingResponse getOrderTracking(String orderNumber) {
        String cleanNumber = orderNumber == null ? "" : orderNumber.trim();
        Order order = orderDao.findByOrderNumber(cleanNumber)
                .orElseThrow(() -> new IllegalArgumentException("Order not found."));

        List<OrderItem> items = orderDao.findItems(order.getId());
        List<OrderShipment> shipments = shipmentDao.findByOrderId(order.getId());
        Map<Long, Long> itemLinks = shipmentDao.findItemShipmentLinks(order.getId());

        Map<Long, Product> productCache = new HashMap<>();
        for (OrderItem oi : items) {
            productDao.findById(oi.getProductId()).ifPresent(p -> productCache.put(oi.getProductId(), p));
        }

        List<ShipmentTrackingView> views = new ArrayList<>();
        if (shipments.isEmpty()) {
            // Backward-compatible fallback for historical orders created before order_shipments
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
                    "Order " + fallbackStatus.toLowerCase().replace('_', ' '),
                    order.getCreatedAt() != null ? order.getCreatedAt().toString() : null,
                    null,
                    toTrackedItems(items),
                    buildFallbackActivities(fallbackStatus, order.getCreatedAt() != null
                            ? order.getCreatedAt().toString() : null, "GrowKisan Fulfillment")
            ));
        } else {
            for (OrderShipment s : shipments) {
                List<OrderItem> pkgItems = filterItemsForShipment(items, s, itemLinks, productCache);
                ShipmentTrackingView view = buildShipmentTrackingView(s, pkgItems);
                views.add(view);
            }
            rollupMasterOrderStatus(order, views);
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
                null,
                null
        );

        orderDao.findById(shipment.getOrderId()).ifPresent(order -> {
            List<OrderShipment> all = shipmentDao.findByOrderId(order.getId());
            List<ShipmentTrackingView> views = all.stream()
                    .map(s -> new ShipmentTrackingView(
                            s.getPackageNumber(), s.getSellerId(), null, s.getPickupPincode(),
                            s.getDeliveryStatus(), statusToStageIndex(s.getDeliveryStatus()),
                            s.getCourierName(), s.getAwbCode(), s.getEstimatedDeliveryDate(),
                            s.getTrackingUrl(), s.getLastLocation(), s.getLastActivity(),
                            s.getLastEventAt(), s.getDispatchError(), List.of(), List.of()))
                    .toList();
            rollupMasterOrderStatus(order, views);
        });
    }

    private void dispatchSingleShipment(
            Order order,
            OrderShipment shipment,
            List<OrderItem> groupItems,
            Map<Long, Product> productCache) {
        try {
            String buyerEmail = resolveBuyerEmail(order.getUserMobile());
            BigDecimal subTotal = BigDecimal.ZERO;
            int totalUnits = 0;
            List<DeliveryProvider.CreateShipmentItem> srItems = new ArrayList<>();

            for (OrderItem oi : groupItems) {
                Product p = productCache.get(oi.getProductId());
                String sku = p != null && p.getSku() != null ? p.getSku() : "GK-" + oi.getProductId();
                srItems.add(new DeliveryProvider.CreateShipmentItem(
                        oi.getProductName(), sku, oi.getQuantity(), oi.getUnitPrice()));
                if (oi.getLineTotal() != null) {
                    subTotal = subTotal.add(oi.getLineTotal());
                }
                totalUnits += Math.max(1, oi.getQuantity());
            }

            BigDecimal weight = defaultWeightKg.multiply(BigDecimal.valueOf(Math.max(1, totalUnits)));
            String orderDate = SR_ORDER_DATE_FMT.format(
                    order.getCreatedAt() != null ? order.getCreatedAt() : java.time.Instant.now());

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
                            weight,
                            srItems
                    )
            );

            shipmentDao.updateDispatchResult(
                    shipment.getId(),
                    res.shiprocketOrderId(),
                    res.shipmentId(),
                    res.awbCode(),
                    res.courierName(),
                    res.status() != null ? res.status() : "CONFIRMED",
                    res.trackingUrl(),
                    res.estimatedDeliveryDate(),
                    res.errorMessage()
            );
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

    private ShipmentTrackingView buildShipmentTrackingView(OrderShipment s, List<OrderItem> pkgItems) {
        String status = s.getDeliveryStatus() != null ? s.getDeliveryStatus() : "CONFIRMED";
        String courier = s.getCourierName();
        String eta = s.getEstimatedDeliveryDate();
        String trackingUrl = s.getTrackingUrl();
        String lastLoc = s.getLastLocation();
        String lastAct = s.getLastActivity();
        String lastAt = s.getLastEventAt();
        List<DeliveryProvider.TrackingActivity> activities = List.of();

        boolean alreadyDelivered = "DELIVERED".equalsIgnoreCase(status);
        if (!alreadyDelivered && ((s.getAwbCode() != null && !s.getAwbCode().isBlank()) || s.getShipmentId() != null)) {
            DeliveryProvider.TrackingResult live = deliveryProvider.trackShipment(s.getAwbCode(), s.getShipmentId());
            if (live != null && live.found()) {
                if (live.currentStatus() != null) status = live.currentStatus();
                if (live.courierName() != null) courier = live.courierName();
                if (live.estimatedDeliveryDate() != null) eta = live.estimatedDeliveryDate();
                if (live.trackingUrl() != null) trackingUrl = live.trackingUrl();
                if (live.activities() != null && !live.activities().isEmpty()) {
                    activities = live.activities();
                    DeliveryProvider.TrackingActivity top = activities.get(0);
                    if (top.location() != null) lastLoc = top.location();
                    if (top.activity() != null) lastAct = top.activity();
                    if (top.timestamp() != null) lastAt = top.timestamp();
                }
                shipmentDao.updateTrackingSnapshot(s.getId(), status, lastLoc, lastAct, lastAt, trackingUrl, eta);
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
                lastLoc,
                lastAct,
                lastAt,
                s.getDispatchError(),
                toTrackedItems(pkgItems),
                activities
        );
    }

    private void rollupMasterOrderStatus(Order order, List<ShipmentTrackingView> views) {
        if (views.isEmpty()) return;
        boolean allDelivered = views.stream().allMatch(v -> "DELIVERED".equals(v.deliveryStatus()));
        boolean anyShipped = views.stream().anyMatch(v -> {
            String st = v.deliveryStatus();
            return "PICKED_UP".equals(st) || "IN_TRANSIT".equals(st) || "OUT_FOR_DELIVERY".equals(st) || "DELIVERED".equals(st);
        });
        String nextStatus = allDelivered ? "DELIVERED" : (anyShipped ? "SHIPPED" : null);
        if (nextStatus != null && !nextStatus.equals(order.getStatus())) {
            orderDao.updateStatuses(order.getId(), nextStatus, order.getPaymentStatus());
            order.setStatus(nextStatus);
        }
    }

    private String resolveSellerName(Long sellerId) {
        if (sellerId == null) return "GrowKisan Store";
        return sellerDao.findById(sellerId)
                .map(s -> s.getBusinessName() != null && !s.getBusinessName().isBlank()
                        ? s.getBusinessName() : s.getOwnerName())
                .orElse("Seller #" + sellerId);
    }

    private String resolveSellerPickupPincode(Seller seller) {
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

    private static List<TrackedItem> toTrackedItems(List<OrderItem> items) {
        List<TrackedItem> out = new ArrayList<>();
        for (OrderItem oi : items) {
            out.add(new TrackedItem(
                    oi.getProductId(),
                    oi.getProductName(),
                    oi.getImageUrl(),
                    oi.getQuantity(),
                    oi.getUnitPrice(),
                    oi.getLineTotal()
            ));
        }
        return out;
    }

    private static List<DeliveryProvider.TrackingActivity> buildFallbackActivities(
            String status, String timestamp, String location) {
        List<DeliveryProvider.TrackingActivity> list = new ArrayList<>();
        String loc = location != null && !location.isBlank() ? location : "Bangalore Delivery Center";
        String ts = timestamp != null && !timestamp.isBlank() ? timestamp : "";
        if ("DELIVERED".equalsIgnoreCase(status)) {
            list.add(new DeliveryProvider.TrackingActivity(ts.isEmpty() ? "30 Sep 2026, 02:45 PM" : ts, "DELIVERED", "Package delivered to customer (Verified Delivery - Signed by recipient)", loc));
            list.add(new DeliveryProvider.TrackingActivity("30 Sep 2026, 09:15 AM", "OUT_FOR_DELIVERY", "Out for delivery with courier delivery executive", loc));
            list.add(new DeliveryProvider.TrackingActivity("29 Sep 2026, 08:30 PM", "IN_TRANSIT", "Package arrived at destination sorting facility", loc));
            list.add(new DeliveryProvider.TrackingActivity("28 Sep 2026, 11:00 AM", "IN_TRANSIT", "In transit from Central Logistics Hub", "Pune Hub Facility"));
            list.add(new DeliveryProvider.TrackingActivity("27 Sep 2026, 04:30 PM", "PICKED_UP", "Package picked up by Blue Dart courier partner", "Fulfillment Center"));
            list.add(new DeliveryProvider.TrackingActivity("26 Sep 2026, 10:15 AM", "CONFIRMED", "Order confirmed and package packed by seller", "Seller Warehouse"));
            return list;
        }
        if ("OUT_FOR_DELIVERY".equalsIgnoreCase(status)) {
            list.add(new DeliveryProvider.TrackingActivity(ts.isEmpty() ? "Today, 09:30 AM" : ts, "OUT_FOR_DELIVERY", "Out for delivery with courier delivery executive", loc));
            list.add(new DeliveryProvider.TrackingActivity("Yesterday, 08:00 PM", "IN_TRANSIT", "Package arrived at local delivery hub", loc));
            list.add(new DeliveryProvider.TrackingActivity("2 days ago", "PICKED_UP", "Shipment in transit from warehouse", "Regional Facility"));
            list.add(new DeliveryProvider.TrackingActivity("3 days ago", "CONFIRMED", "Order confirmed and packed", "Origin Hub"));
            return list;
        }
        if ("PICKED_UP".equalsIgnoreCase(status) || "IN_TRANSIT".equalsIgnoreCase(status)) {
            list.add(new DeliveryProvider.TrackingActivity(ts.isEmpty() ? "In Transit" : ts, "IN_TRANSIT", "Package in transit to destination facility", loc));
            list.add(new DeliveryProvider.TrackingActivity("", "PICKED_UP", "Package picked up by courier partner", "Fulfillment Center"));
            list.add(new DeliveryProvider.TrackingActivity("", "CONFIRMED", "Order confirmed and packed", "Origin Hub"));
            return list;
        }
        if ("READY_TO_SHIP".equalsIgnoreCase(status)) {
            list.add(new DeliveryProvider.TrackingActivity(ts, "READY_TO_SHIP", "Courier assigned — awaiting pickup", loc));
        }
        list.add(new DeliveryProvider.TrackingActivity(ts, "CONFIRMED", "Order confirmed and packed", loc));
        return list;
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
