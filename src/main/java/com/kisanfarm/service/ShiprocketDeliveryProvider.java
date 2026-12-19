package com.kisanfarm.service;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Function;

/**
 * Production delivery provider backed by Shiprocket API v2.
 *
 * <p>Optimizations:
 * <ul>
 *   <li>Caches the Shiprocket JWT Bearer token in memory (valid for 10 days,
 *       refreshed proactively after 9 days or automatically on 401).</li>
 *   <li>Caches pincode serviceability and tracking responses in bounded TTL
 *       caches to reduce external API round-trips and latency.</li>
 * </ul>
 */
@Component
@ConditionalOnProperty(name = "kisanfarm.delivery.provider", havingValue = "shiprocket")
public class ShiprocketDeliveryProvider implements DeliveryProvider {

    private static final Logger log = LoggerFactory.getLogger(ShiprocketDeliveryProvider.class);
    private static final Duration TOKEN_CACHE_DURATION = Duration.ofDays(9);
    private static final int MAX_CACHE_ENTRIES = 2000;

    private final String email;
    private final String password;
    private final Duration serviceabilityCacheTtl;
    private final Duration trackingCacheTtl;
    private final RestClient http;

    private final ReentrantLock tokenLock = new ReentrantLock();
    private volatile String cachedToken;
    private volatile Instant tokenExpiresAt = Instant.EPOCH;

    private record CacheEntry<T>(T value, Instant expiresAt) {}
    private final ConcurrentHashMap<String, CacheEntry<ServiceabilityResult>> serviceabilityCache =
            new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, CacheEntry<TrackingResult>> trackingCache =
            new ConcurrentHashMap<>();

    @Autowired
    public ShiprocketDeliveryProvider(
            @Value("${kisanfarm.shiprocket.email:}") String email,
            @Value("${kisanfarm.shiprocket.password:}") String password,
            @Value("${kisanfarm.delivery.cache-ttl-minutes:30}") long cacheTtlMinutes,
            @Value("${kisanfarm.delivery.tracking-cache-minutes:2}") long trackingCacheMinutes,
            @Qualifier("shiprocketRestClient") RestClient http) {
        this.email = email == null ? "" : email.trim();
        this.password = password == null ? "" : password;
        this.serviceabilityCacheTtl = Duration.ofMinutes(Math.max(0, cacheTtlMinutes));
        this.trackingCacheTtl = Duration.ofMinutes(Math.max(0, trackingCacheMinutes));
        this.http = http;
    }

    /** Package-private constructor for unit testing with {@code MockRestServiceServer}. */
    ShiprocketDeliveryProvider(
            String email,
            String password,
            String baseUrl,
            long cacheTtlMinutes,
            RestClient.Builder builder) {
        this(email, password, baseUrl, cacheTtlMinutes, 0, builder);
    }

    ShiprocketDeliveryProvider(
            String email,
            String password,
            String baseUrl,
            long cacheTtlMinutes,
            long trackingCacheMinutes,
            RestClient.Builder builder) {
        this.email = email == null ? "" : email.trim();
        this.password = password == null ? "" : password;
        this.serviceabilityCacheTtl = Duration.ofMinutes(Math.max(0, cacheTtlMinutes));
        this.trackingCacheTtl = Duration.ofMinutes(Math.max(0, trackingCacheMinutes));
        this.http = builder.baseUrl(baseUrl).build();
    }

    @PostConstruct
    void init() {
        if (email.isBlank() || password.isBlank()) {
            throw new IllegalStateException(
                    "Shiprocket delivery provider is active but SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD are not set.");
        }
        log.info("Shiprocket delivery provider initialized (serviceability cache {}m, tracking cache {}m).",
                serviceabilityCacheTtl.toMinutes(), trackingCacheTtl.toMinutes());
    }

    @Override
    public String name() {
        return "shiprocket";
    }

    @Override
    public ServiceabilityResult checkServiceability(ServiceabilityRequest request) {
        BigDecimal weight = normalizeWeight(request.weightKg());
        String cacheKey = buildCacheKey(request.pickupPincode(), request.deliveryPincode(), weight, request.cod());

        ServiceabilityResult cached = getCached(serviceabilityCache, cacheKey, serviceabilityCacheTtl);
        if (cached != null) {
            return cached;
        }

        try {
            ServiceabilityResult fresh = executeWithTokenRetry(token ->
                    callServiceabilityApi(request, weight, token));
            putCached(serviceabilityCache, cacheKey, fresh, serviceabilityCacheTtl);
            return fresh;
        } catch (HttpClientErrorException ex) {
            if (ex.getStatusCode() == HttpStatus.NOT_FOUND || ex.getStatusCode() == HttpStatus.UNPROCESSABLE_ENTITY) {
                ServiceabilityResult unserviceable = unserviceableResult(request.deliveryPincode());
                putCached(serviceabilityCache, cacheKey, unserviceable, serviceabilityCacheTtl);
                return unserviceable;
            }
            log.warn("Shiprocket HTTP error ({}): {}", ex.getStatusCode(), ex.getMessage());
            throw new DeliveryServiceException("Unable to check delivery availability right now. Please try again.");
        } catch (DeliveryServiceException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Shiprocket serviceability error for {}: {}", request.deliveryPincode(), ex.getMessage());
            throw new DeliveryServiceException("Unable to check delivery availability right now. Please try again.");
        }
    }

    @Override
    public ShipmentResult createShipment(CreateShipmentRequest request) {
        try {
            Map<String, Object> payload = buildAdhocOrderPayload(request);
            Map<?, ?> createResp = executeWithTokenRetry(token -> http.post()
                    .uri("/orders/create/adhoc")
                    .header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(Map.class));

            Long srOrderId = toLong(createResp == null ? null : createResp.get("order_id"));
            Long shipmentId = toLong(createResp == null ? null : createResp.get("shipment_id"));

            if (shipmentId == null) {
                String msg = str(createResp, "message");
                return new ShipmentResult(false, srOrderId, null, null, null,
                        "CONFIRMED", null, null,
                        msg != null ? msg : "Shiprocket did not return a shipment ID.");
            }

            try {
                Map<?, ?> awbResp = executeWithTokenRetry(token -> http.post()
                        .uri("/courier/assign/awb")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(Map.of("shipment_id", shipmentId))
                        .retrieve()
                        .body(Map.class));

                Map<?, ?> responseWrapper = asMap(awbResp == null ? null : awbResp.get("response"));
                Map<?, ?> awbData = asMap(responseWrapper == null ? null : responseWrapper.get("data"));
                String awbCode = str(awbData, "awb_code");
                String courierName = str(awbData, "courier_name");
                String etd = str(awbData, "etd");

                if (awbCode != null) {
                    String trackingUrl = "https://shiprocket.co/tracking/" + awbCode;
                    return new ShipmentResult(true, srOrderId, shipmentId, awbCode, courierName,
                            "READY_TO_SHIP", trackingUrl, etd, null);
                }
                String awbErr = str(awbData, "awb_assign_error");
                return new ShipmentResult(true, srOrderId, shipmentId, null, courierName,
                        "CONFIRMED", null, etd,
                        awbErr != null ? awbErr : "Shipment created; awaiting courier AWB assignment.");
            } catch (Exception awbEx) {
                log.warn("Shiprocket AWB assignment failed for shipment {}: {}", shipmentId, awbEx.getMessage());
                return new ShipmentResult(true, srOrderId, shipmentId, null, null,
                        "CONFIRMED", null, null,
                        "Shipment created in Shiprocket; AWB assignment pending.");
            }
        } catch (Exception ex) {
            log.warn("Shiprocket createShipment failed for {}: {}", request.packageNumber(), ex.getMessage());
            return new ShipmentResult(false, null, null, null, null,
                    "CONFIRMED", null, null, ex.getMessage());
        }
    }

    @Override
    public TrackingResult trackShipment(String awbCode, Long shipmentId) {
        String cleanAwb = awbCode == null ? "" : awbCode.trim();
        if (cleanAwb.isEmpty() && shipmentId == null) {
            return new TrackingResult(false, null, null, null, null, null, List.of());
        }

        String cacheKey = !cleanAwb.isEmpty() ? "awb:" + cleanAwb : "shp:" + shipmentId;
        TrackingResult cached = getCached(trackingCache, cacheKey, trackingCacheTtl);
        if (cached != null) {
            return cached;
        }

        try {
            Map<?, ?> body = executeWithTokenRetry(token -> {
                String path = !cleanAwb.isEmpty()
                        ? "/courier/track/awb/" + cleanAwb
                        : "/courier/track/shipment/" + shipmentId;
                return http.get()
                        .uri(path)
                        .header("Authorization", "Bearer " + token)
                        .retrieve()
                        .body(Map.class);
            });

            TrackingResult result = parseTrackingResponse(cleanAwb, body);
            if (result.found()) {
                putCached(trackingCache, cacheKey, result, trackingCacheTtl);
            }
            return result;
        } catch (HttpClientErrorException ex) {
            if (ex.getStatusCode() == HttpStatus.NOT_FOUND) {
                return new TrackingResult(false, null, null, cleanAwb, null, null, List.of());
            }
            log.warn("Shiprocket tracking HTTP error for {}: {}", cacheKey, ex.getMessage());
            return new TrackingResult(false, null, null, cleanAwb, null, null, List.of());
        } catch (Exception ex) {
            log.warn("Shiprocket tracking error for {}: {}", cacheKey, ex.getMessage());
            return new TrackingResult(false, null, null, cleanAwb, null, null, List.of());
        }
    }

    @Override
    public PickupLocationResult registerPickupLocation(PickupLocationRequest request) {
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("pickup_location", request.pickupLocation());
            payload.put("name", request.name() != null ? request.name() : request.pickupLocation());
            payload.put("email", request.email());
            payload.put("phone", request.phone());
            payload.put("address", request.address());
            payload.put("address_2", "");
            payload.put("city", request.city());
            payload.put("state", request.state());
            payload.put("country", "India");
            payload.put("pin_code", request.pincode());

            Map<?, ?> body = executeWithTokenRetry(token -> http.post()
                    .uri("/settings/company/addpickup")
                    .header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(Map.class));

            boolean success = body != null && (isTruthy(body.get("success")) || body.get("pickup_id") != null);
            String msg = str(body, "message");
            if (success) {
                return new PickupLocationResult(true, request.pickupLocation(),
                        msg != null ? msg : "Pickup location registered with Shiprocket.");
            }
            return new PickupLocationResult(false, request.pickupLocation(),
                    msg != null ? msg : "Shiprocket did not confirm pickup location registration.");
        } catch (Exception ex) {
            log.warn("Shiprocket addpickup failed for {}: {}", request.pickupLocation(), ex.getMessage());
            return new PickupLocationResult(false, request.pickupLocation(), ex.getMessage());
        }
    }

    @Override
    public SchedulePickupResult schedulePickup(Long shipmentId) {
        if (shipmentId == null) {
            return new SchedulePickupResult(false, null, "Shiprocket shipment ID is required to schedule pickup.");
        }
        try {
            Map<?, ?> body = executeWithTokenRetry(token -> http.post()
                    .uri("/courier/generate/pickup")
                    .header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("shipment_id", List.of(shipmentId)))
                    .retrieve()
                    .body(Map.class));

            int status = toInt(body == null ? null : body.get("pickup_status")) != null
                    ? toInt(body.get("pickup_status")) : 0;
            Map<?, ?> resp = asMap(body == null ? null : body.get("response"));
            String pickupDate = str(resp, "pickup_scheduled_date");
            String msg = str(resp, "data");
            if (msg == null) msg = str(body, "message");

            if (status == 1 || pickupDate != null) {
                return new SchedulePickupResult(true, pickupDate,
                        msg != null ? msg : "Courier pickup scheduled.");
            }
            return new SchedulePickupResult(false, null,
                    msg != null ? msg : "Could not schedule pickup in Shiprocket.");
        } catch (Exception ex) {
            log.warn("Shiprocket schedulePickup failed for {}: {}", shipmentId, ex.getMessage());
            return new SchedulePickupResult(false, null, ex.getMessage());
        }
    }

    @Override
    public DocumentResult generateLabel(Long shipmentId) {
        if (shipmentId == null) {
            return new DocumentResult(false, null, "Shiprocket shipment ID is required to generate a label.");
        }
        try {
            Map<?, ?> body = executeWithTokenRetry(token -> http.post()
                    .uri("/courier/generate/label")
                    .header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("shipment_id", List.of(shipmentId)))
                    .retrieve()
                    .body(Map.class));

            String url = str(body, "label_url");
            String msg = str(body, "response");
            if (url != null) {
                return new DocumentResult(true, url, msg != null ? msg : "Shipping label generated.");
            }
            return new DocumentResult(false, null,
                    msg != null ? msg : "Shiprocket did not return a label URL.");
        } catch (Exception ex) {
            log.warn("Shiprocket generateLabel failed for {}: {}", shipmentId, ex.getMessage());
            return new DocumentResult(false, null, ex.getMessage());
        }
    }

    @Override
    public DocumentResult generateManifest(Long shipmentId) {
        if (shipmentId == null) {
            return new DocumentResult(false, null, "Shiprocket shipment ID is required to generate a manifest.");
        }
        try {
            Map<?, ?> body = executeWithTokenRetry(token -> http.post()
                    .uri("/manifests/generate")
                    .header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("shipment_id", List.of(shipmentId)))
                    .retrieve()
                    .body(Map.class));

            String url = str(body, "manifest_url");
            String msg = str(body, "message");
            if (url != null) {
                return new DocumentResult(true, url, msg != null ? msg : "Manifest generated.");
            }
            return new DocumentResult(false, null,
                    msg != null ? msg : "Shiprocket did not return a manifest URL.");
        } catch (Exception ex) {
            log.warn("Shiprocket generateManifest failed for {}: {}", shipmentId, ex.getMessage());
            return new DocumentResult(false, null, ex.getMessage());
        }
    }

    @Override
    public DocumentResult generateInvoice(Long shiprocketOrderId) {
        if (shiprocketOrderId == null) {
            return new DocumentResult(false, null, "Shiprocket order ID is required to generate an invoice.");
        }
        try {
            Map<?, ?> body = executeWithTokenRetry(token -> http.post()
                    .uri("/orders/print/invoice")
                    .header("Authorization", "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("ids", List.of(shiprocketOrderId)))
                    .retrieve()
                    .body(Map.class));

            String url = str(body, "invoice_url");
            String msg = str(body, "message");
            if (url != null) {
                return new DocumentResult(true, url, msg != null ? msg : "Invoice generated.");
            }
            return new DocumentResult(false, null,
                    msg != null ? msg : "Shiprocket did not return an invoice URL.");
        } catch (Exception ex) {
            log.warn("Shiprocket generateInvoice failed for {}: {}", shiprocketOrderId, ex.getMessage());
            return new DocumentResult(false, null, ex.getMessage());
        }
    }

    @Override
    public CancelResult cancelShipment(Long shiprocketOrderId, String awbCode) {
        try {
            String cleanAwb = awbCode == null ? "" : awbCode.trim();
            if (!cleanAwb.isEmpty()) {
                executeWithTokenRetry(token -> http.post()
                        .uri("/orders/cancel/shipment/awbs")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(Map.of("awbs", List.of(cleanAwb)))
                        .retrieve()
                        .body(Map.class));
            }
            if (shiprocketOrderId != null) {
                executeWithTokenRetry(token -> http.post()
                        .uri("/orders/cancel")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(Map.of("ids", List.of(shiprocketOrderId)))
                        .retrieve()
                        .body(Map.class));
            }
            return new CancelResult(true, "Cancelled in Shiprocket.");
        } catch (Exception ex) {
            log.warn("Shiprocket cancelShipment failed (orderId={}, awb={}): {}",
                    shiprocketOrderId, awbCode, ex.getMessage());
            return new CancelResult(false, ex.getMessage());
        }
    }

    private <T> T executeWithTokenRetry(Function<String, T> call) {
        String token = getAuthToken(false);
        try {
            return call.apply(token);
        } catch (HttpClientErrorException.Unauthorized ex) {
            log.debug("Shiprocket token rejected (401); refreshing and retrying.");
            String freshToken = getAuthToken(true);
            return call.apply(freshToken);
        }
    }

    private ServiceabilityResult callServiceabilityApi(
            ServiceabilityRequest request, BigDecimal weight, String token) {
        Map<?, ?> body = http.get()
                .uri(uriBuilder -> uriBuilder
                        .path("/courier/serviceability/")
                        .queryParam("pickup_postcode", request.pickupPincode())
                        .queryParam("delivery_postcode", request.deliveryPincode())
                        .queryParam("weight", weight.stripTrailingZeros().toPlainString())
                        .queryParam("cod", request.cod() ? 1 : 0)
                        .build())
                .header("Authorization", "Bearer " + token)
                .retrieve()
                .body(Map.class);

        return parseServiceabilityResponse(request.deliveryPincode(), body);
    }

    private Map<String, Object> buildAdhocOrderPayload(CreateShipmentRequest req) {
        String fullName = req.customerName() != null ? req.customerName().trim() : "Customer";
        String[] parts = fullName.split("\\s+", 2);
        String firstName = parts[0];
        String lastName = parts.length > 1 ? parts[1] : "";

        List<Map<String, Object>> items = new ArrayList<>();
        if (req.items() != null) {
            for (CreateShipmentItem it : req.items()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("name", it.name());
                m.put("sku", it.sku() != null && !it.sku().isBlank() ? it.sku() : "GK-SKU");
                m.put("units", Math.max(1, it.units()));
                m.put("selling_price", it.sellingPrice() != null ? it.sellingPrice() : BigDecimal.ZERO);
                items.add(m);
            }
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("order_id", req.packageNumber());
        body.put("order_date", req.orderDate());
        body.put("pickup_location", req.pickupLocation());
        body.put("billing_customer_name", firstName);
        body.put("billing_last_name", lastName);
        body.put("billing_address", req.addressLine1());
        body.put("billing_address_2", req.addressLine2() != null ? req.addressLine2() : "");
        body.put("billing_city", req.city());
        body.put("billing_pincode", req.pincode());
        body.put("billing_state", req.state());
        body.put("billing_country", "India");
        body.put("billing_email", req.email() != null && !req.email().isBlank()
                ? req.email() : "customer@kisanfarm.in");
        body.put("billing_phone", req.phone());
        body.put("shipping_is_billing", true);
        body.put("order_items", items);
        body.put("payment_method", req.cod() ? "COD" : "Prepaid");
        body.put("sub_total", req.subTotal() != null ? req.subTotal() : BigDecimal.ZERO);
        body.put("length", normalizeDimension(req.lengthCm()));
        body.put("breadth", normalizeDimension(req.breadthCm()));
        body.put("height", normalizeDimension(req.heightCm()));
        body.put("weight", normalizeWeight(req.weightKg()));
        return body;
    }

    private TrackingResult parseTrackingResponse(String requestedAwb, Map<?, ?> body) {
        Map<?, ?> trackingData = asMap(body == null ? null : body.get("tracking_data"));
        if (trackingData == null) {
            return new TrackingResult(false, null, null, requestedAwb, null, null, List.of());
        }

        List<Map<?, ?>> trackList = asMapList(trackingData.get("shipment_track"));
        Map<?, ?> summary = trackList.isEmpty() ? null : trackList.get(0);

        if (summary == null) {
            return new TrackingResult(false, null, null, requestedAwb, null, null, List.of());
        }

        String rawStatus = str(summary, "current_status");
        String normalizedStatus = DeliveryProvider.normalizeStatus(rawStatus);
        String courierName = str(summary, "courier_name");
        String awb = str(summary, "awb_code") != null ? str(summary, "awb_code") : requestedAwb;
        String etd = str(summary, "edd") != null ? str(summary, "edd") : str(summary, "etd");
        String trackUrl = str(trackingData, "track_url");
        if (trackUrl == null && awb != null && !awb.isBlank()) {
            trackUrl = "https://shiprocket.co/tracking/" + awb;
        }

        List<TrackingActivity> activities = new ArrayList<>();
        for (Map<?, ?> act : asMapList(trackingData.get("shipment_track_activities"))) {
            String date = str(act, "date");
            String actText = str(act, "activity");
            String location = str(act, "location");
            String srLabel = str(act, "sr-status-label");
            String status = DeliveryProvider.normalizeStatus(srLabel != null ? srLabel : actText);
            activities.add(new TrackingActivity(date, status, actText, location));
        }

        return new TrackingResult(true, normalizedStatus, courierName, awb, etd, trackUrl, activities);
    }

    private String getAuthToken(boolean forceRefresh) {
        if (!forceRefresh && cachedToken != null && Instant.now().isBefore(tokenExpiresAt)) {
            return cachedToken;
        }
        tokenLock.lock();
        try {
            if (!forceRefresh && cachedToken != null && Instant.now().isBefore(tokenExpiresAt)) {
                return cachedToken;
            }
            Map<?, ?> authBody = http.post()
                    .uri("/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("email", email, "password", password))
                    .retrieve()
                    .body(Map.class);

            String token = str(authBody, "token");
            if (token == null || token.isBlank()) {
                throw new DeliveryServiceException("Shiprocket authentication failed: empty token.");
            }
            cachedToken = token;
            tokenExpiresAt = Instant.now().plus(TOKEN_CACHE_DURATION);
            return cachedToken;
        } catch (DeliveryServiceException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Shiprocket login error: {}", ex.getMessage());
            throw new DeliveryServiceException("Delivery service authentication failed.");
        } finally {
            tokenLock.unlock();
        }
    }

    private ServiceabilityResult parseServiceabilityResponse(String deliveryPincode, Map<?, ?> body) {
        Map<?, ?> data = asMap(body == null ? null : body.get("data"));
        List<Map<?, ?>> couriers = asMapList(data == null ? null : data.get("available_courier_companies"))
                .stream()
                .filter(c -> !isBlocked(c))
                .toList();

        if (couriers.isEmpty()) {
            return unserviceableResult(deliveryPincode);
        }

        Integer recommendedId = toInt(data == null ? null : data.get("recommended_courier_company_id"));
        Map<?, ?> selected = selectOptimalCourier(couriers, recommendedId);

        String courierName = str(selected, "courier_name");
        Integer days = toInt(selected.get("estimated_delivery_days"));
        String etd = str(selected, "etd");
        String city = str(selected, "city");
        BigDecimal rate = toBigDecimal(selected.get("rate"));
        if (rate == null) {
            rate = toBigDecimal(selected.get("freight_charge"));
        }
        if (rate != null) {
            rate = rate.setScale(2, RoundingMode.HALF_UP);
        }
        boolean codAvailable = isTruthy(selected.get("cod"));

        String message = etd != null && !etd.isBlank()
                ? "Estimated delivery by " + etd
                : (days != null ? "Estimated delivery in " + days + " day(s)" : "Delivery available");

        return new ServiceabilityResult(
                true,
                deliveryPincode,
                city,
                courierName,
                days,
                etd,
                rate,
                codAvailable,
                message
        );
    }

    private static Map<?, ?> selectOptimalCourier(List<Map<?, ?>> couriers, Integer recommendedId) {
        if (recommendedId != null && recommendedId > 0) {
            for (Map<?, ?> c : couriers) {
                Integer cid = toInt(c.get("courier_company_id"));
                if (recommendedId.equals(cid)) {
                    return c;
                }
            }
        }
        return couriers.stream()
                .min(Comparator
                        .comparing((Map<?, ?> c) -> {
                            BigDecimal rate = toBigDecimal(c.get("rate"));
                            return rate != null ? rate : new BigDecimal("999999");
                        })
                        .thenComparing(c -> {
                            Integer days = toInt(c.get("estimated_delivery_days"));
                            return days != null ? days : 999;
                        }))
                .orElse(couriers.get(0));
    }

    private static ServiceabilityResult unserviceableResult(String deliveryPincode) {
        return new ServiceabilityResult(
                false,
                deliveryPincode,
                null,
                null,
                null,
                null,
                null,
                false,
                "Delivery is currently not available for pincode " + deliveryPincode + "."
        );
    }

    private <T> T getCached(ConcurrentHashMap<String, CacheEntry<T>> cache, String key, Duration ttl) {
        if (ttl.isZero() || ttl.isNegative()) return null;
        CacheEntry<T> entry = cache.get(key);
        if (entry == null) return null;
        if (Instant.now().isAfter(entry.expiresAt())) {
            cache.remove(key, entry);
            return null;
        }
        return entry.value();
    }

    private <T> void putCached(ConcurrentHashMap<String, CacheEntry<T>> cache, String key, T value, Duration ttl) {
        if (ttl.isZero() || ttl.isNegative()) return;
        if (cache.size() >= MAX_CACHE_ENTRIES) {
            Instant now = Instant.now();
            cache.entrySet().removeIf(e -> now.isAfter(e.getValue().expiresAt()));
            if (cache.size() >= MAX_CACHE_ENTRIES) {
                cache.clear();
            }
        }
        cache.put(key, new CacheEntry<>(value, Instant.now().plus(ttl)));
    }

    private static String buildCacheKey(String pickup, String delivery, BigDecimal weight, boolean cod) {
        return pickup + ":" + delivery + ":" + weight.stripTrailingZeros().toPlainString() + ":" + cod;
    }

    private static BigDecimal normalizeWeight(BigDecimal weight) {
        if (weight == null || weight.signum() <= 0) {
            return new BigDecimal("0.5");
        }
        return weight;
    }

    private static BigDecimal normalizeDimension(BigDecimal cm) {
        if (cm == null || cm.signum() <= 0) {
            return new BigDecimal("10");
        }
        return cm;
    }

    private static boolean isBlocked(Map<?, ?> courier) {
        return isTruthy(courier.get("blocked"));
    }

    private static boolean isTruthy(Object val) {
        if (val == null) return false;
        if (val instanceof Boolean b) return b;
        if (val instanceof Number n) return n.intValue() == 1;
        String s = String.valueOf(val).trim();
        return "1".equals(s) || "true".equalsIgnoreCase(s);
    }

    private static Map<?, ?> asMap(Object obj) {
        return obj instanceof Map<?, ?> m ? m : null;
    }

    private static List<Map<?, ?>> asMapList(Object obj) {
        if (!(obj instanceof List<?> list)) return List.of();
        List<Map<?, ?>> out = new ArrayList<>(list.size());
        for (Object item : list) {
            if (item instanceof Map<?, ?> m) {
                out.add(m);
            }
        }
        return out;
    }

    private static String str(Map<?, ?> map, String key) {
        if (map == null) return null;
        Object v = map.get(key);
        if (v == null) return null;
        String s = String.valueOf(v).trim();
        return s.isEmpty() ? null : s;
    }

    private static Integer toInt(Object val) {
        if (val == null) return null;
        if (val instanceof Number n) return n.intValue();
        try {
            return Integer.parseInt(String.valueOf(val).trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static Long toLong(Object val) {
        if (val == null) return null;
        if (val instanceof Number n) return n.longValue();
        try {
            return Long.parseLong(String.valueOf(val).trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static BigDecimal toBigDecimal(Object val) {
        if (val == null) return null;
        if (val instanceof BigDecimal bd) return bd;
        if (val instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        try {
            String s = String.valueOf(val).trim();
            return s.isEmpty() ? null : new BigDecimal(s);
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
