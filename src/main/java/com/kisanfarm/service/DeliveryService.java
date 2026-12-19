package com.kisanfarm.service;

import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.dao.SellerDao;
import com.kisanfarm.model.Product;
import com.kisanfarm.model.Seller;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Orchestrates single-product and multi-seller cart pincode serviceability
 * checks, warehouse pickup pincode resolution (structured seller pickup fields
 * with legacy address fallback), real product weight aggregation, and delivery
 * pricing rules.
 *
 * <p>Free shipping is controlled by {@code kisanfarm.order.free-delivery-threshold}.
 * Setting it to {@code 0.00} disables free shipping so the exact provider quote
 * is shown and charged at checkout.
 */
@Service
public class DeliveryService {

    private static final Pattern INDIAN_PINCODE_PATTERN = Pattern.compile("^[1-9][0-9]{5}$");
    private static final Pattern EMBEDDED_PINCODE_PATTERN = Pattern.compile("\\b([1-9][0-9]{5})\\b");

    private final DeliveryProvider deliveryProvider;
    private final ProductDao productDao;
    private final SellerDao sellerDao;

    private final String defaultPickupPincode;
    private final BigDecimal defaultWeightKg;
    private final BigDecimal configuredDeliveryCharge;
    private final BigDecimal freeDeliveryThreshold;

    public DeliveryService(
            DeliveryProvider deliveryProvider,
            ProductDao productDao,
            SellerDao sellerDao,
            @Value("${kisanfarm.delivery.default-pickup-pincode:411001}") String defaultPickupPincode,
            @Value("${kisanfarm.delivery.default-weight-kg:0.5}") BigDecimal defaultWeightKg,
            @Value("${kisanfarm.order.delivery-charge:0.00}") BigDecimal configuredDeliveryCharge,
            @Value("${kisanfarm.order.free-delivery-threshold:0.00}") BigDecimal freeDeliveryThreshold) {
        this.deliveryProvider = deliveryProvider;
        this.productDao = productDao;
        this.sellerDao = sellerDao;
        this.defaultPickupPincode = normalizePincode(defaultPickupPincode, "411001");
        this.defaultWeightKg = defaultWeightKg != null && defaultWeightKg.signum() > 0
                ? defaultWeightKg : new BigDecimal("0.5");
        this.configuredDeliveryCharge = configuredDeliveryCharge != null
                ? configuredDeliveryCharge : BigDecimal.ZERO;
        this.freeDeliveryThreshold = freeDeliveryThreshold != null
                ? freeDeliveryThreshold : BigDecimal.ZERO;
    }

    public record DeliveryCheckResponse(
            boolean serviceable,
            String pincode,
            String pickupPincode,
            String city,
            String courierName,
            Integer estimatedDays,
            String estimatedDeliveryDate,
            BigDecimal shippingCharge,
            boolean freeDelivery,
            BigDecimal freeDeliveryThreshold,
            boolean codAvailable,
            String provider,
            String message
    ) {}

    public record CartDeliveryItemRequest(Long productId, int quantity) {}

    public record CartItemDeliveryStatus(
            Long productId,
            String productName,
            Long sellerId,
            String pickupPincode,
            boolean serviceable,
            String courierName,
            Integer estimatedDays,
            String estimatedDeliveryDate,
            BigDecimal shippingRate,
            boolean codAvailable,
            String message
    ) {}

    public record CartDeliveryCheckResponse(
            boolean allServiceable,
            String pincode,
            String city,
            int serviceableCount,
            int unserviceableCount,
            BigDecimal totalShippingCharge,
            boolean freeDelivery,
            Integer maxEstimatedDays,
            String estimatedDeliveryDate,
            boolean codAvailable,
            String provider,
            List<CartItemDeliveryStatus> items,
            String message
    ) {}

    public DeliveryCheckResponse checkServiceability(
            String rawPincode,
            Long productId,
            BigDecimal subtotal,
            BigDecimal weightKg,
            boolean cod) {

        String deliveryPincode = validatePincode(rawPincode);

        Optional<Product> productOpt = productId != null
                ? productDao.findById(productId)
                : Optional.empty();

        String pickupPincode = resolveSellerPickupPincode(productOpt.orElse(null), new HashMap<>());
        BigDecimal effectiveWeight;
        if (weightKg != null && weightKg.signum() > 0) {
            effectiveWeight = weightKg;
        } else {
            effectiveWeight = resolveProductWeight(productOpt.orElse(null));
        }

        DeliveryProvider.ServiceabilityResult result = deliveryProvider.checkServiceability(
                new DeliveryProvider.ServiceabilityRequest(
                        pickupPincode,
                        deliveryPincode,
                        effectiveWeight,
                        cod
                )
        );

        if (!result.serviceable()) {
            return new DeliveryCheckResponse(
                    false,
                    deliveryPincode,
                    pickupPincode,
                    result.city(),
                    null,
                    null,
                    null,
                    null,
                    false,
                    freeDeliveryThreshold,
                    false,
                    deliveryProvider.name(),
                    result.message()
            );
        }

        BigDecimal orderValue = resolveOrderValue(subtotal, productOpt.orElse(null));
        boolean isFree = freeDeliveryThreshold.signum() > 0
                && orderValue != null
                && orderValue.compareTo(freeDeliveryThreshold) >= 0;

        BigDecimal finalCharge;
        if (isFree) {
            finalCharge = BigDecimal.ZERO;
        } else if (result.shippingRate() != null) {
            finalCharge = result.shippingRate();
        } else {
            finalCharge = configuredDeliveryCharge;
        }

        return new DeliveryCheckResponse(
                true,
                deliveryPincode,
                pickupPincode,
                result.city(),
                result.courierName(),
                result.estimatedDays(),
                result.estimatedDeliveryDate(),
                finalCharge,
                isFree,
                freeDeliveryThreshold,
                result.codAvailable(),
                deliveryProvider.name(),
                result.message()
        );
    }

    /**
     * Checks delivery availability for a multi-seller cart in one call.
     * Groups products by warehouse pickup pincode so each unique seller-to-buyer
     * route is queried only once using real aggregated product weights.
     */
    public CartDeliveryCheckResponse checkCartServiceability(
            String rawPincode,
            List<CartDeliveryItemRequest> cartItems,
            BigDecimal subtotalOverride,
            boolean cod) {

        String deliveryPincode = validatePincode(rawPincode);
        if (cartItems == null || cartItems.isEmpty()) {
            throw new IllegalArgumentException("Cart items are required to check delivery.");
        }

        Map<Long, Optional<Seller>> sellerCache = new HashMap<>();
        Map<Long, Product> resolvedProducts = new LinkedHashMap<>();
        Map<String, BigDecimal> weightByPickup = new HashMap<>();
        BigDecimal computedSubtotal = BigDecimal.ZERO;

        for (CartDeliveryItemRequest req : cartItems) {
            if (req == null || req.productId() == null) continue;
            Product product = productDao.findById(req.productId()).orElse(null);
            resolvedProducts.put(req.productId(), product);
            if (product != null) {
                int qty = Math.max(1, req.quantity());
                String pickup = resolveSellerPickupPincode(product, sellerCache);
                BigDecimal unitWeight = resolveProductWeight(product);
                BigDecimal itemWeight = unitWeight.multiply(BigDecimal.valueOf(qty));
                weightByPickup.merge(pickup, itemWeight, BigDecimal::add);
                if (product.getEffectivePrice() != null) {
                    computedSubtotal = computedSubtotal.add(
                            product.getEffectivePrice().multiply(BigDecimal.valueOf(qty)));
                }
            }
        }

        Map<String, DeliveryProvider.ServiceabilityResult> routeResults = new HashMap<>();
        for (Map.Entry<String, BigDecimal> entry : weightByPickup.entrySet()) {
            String pickup = entry.getKey();
            DeliveryProvider.ServiceabilityResult res = deliveryProvider.checkServiceability(
                    new DeliveryProvider.ServiceabilityRequest(pickup, deliveryPincode, entry.getValue(), cod));
            routeResults.put(pickup, res);
        }

        List<CartItemDeliveryStatus> itemStatuses = new ArrayList<>();
        int serviceableCount = 0;
        int unserviceableCount = 0;
        Integer maxDays = null;
        String latestEta = null;
        String detectedCity = null;
        boolean allCod = true;
        Map<String, BigDecimal> uniquePickupRates = new LinkedHashMap<>();

        for (CartDeliveryItemRequest req : cartItems) {
            if (req == null || req.productId() == null) continue;
            Product product = resolvedProducts.get(req.productId());
            if (product == null) {
                unserviceableCount++;
                allCod = false;
                itemStatuses.add(new CartItemDeliveryStatus(
                        req.productId(), null, null, defaultPickupPincode,
                        false, null, null, null, null, false,
                        "Product is no longer available."));
                continue;
            }

            String pickup = resolveSellerPickupPincode(product, sellerCache);
            DeliveryProvider.ServiceabilityResult route = routeResults.get(pickup);
            if (route != null && route.serviceable()) {
                serviceableCount++;
                if (detectedCity == null && route.city() != null) {
                    detectedCity = route.city();
                }
                if (!route.codAvailable()) {
                    allCod = false;
                }
                if (route.estimatedDays() != null && (maxDays == null || route.estimatedDays() > maxDays)) {
                    maxDays = route.estimatedDays();
                    latestEta = route.estimatedDeliveryDate();
                } else if (latestEta == null && route.estimatedDeliveryDate() != null) {
                    latestEta = route.estimatedDeliveryDate();
                }
                if (route.shippingRate() != null) {
                    uniquePickupRates.putIfAbsent(pickup, route.shippingRate());
                }
                itemStatuses.add(new CartItemDeliveryStatus(
                        product.getId(),
                        product.getName(),
                        product.getSellerId(),
                        pickup,
                        true,
                        route.courierName(),
                        route.estimatedDays(),
                        route.estimatedDeliveryDate(),
                        route.shippingRate(),
                        route.codAvailable(),
                        route.message()));
            } else {
                unserviceableCount++;
                allCod = false;
                String errMsg = route != null && route.message() != null
                        ? route.message()
                        : "Not deliverable to " + deliveryPincode + " from seller warehouse (" + pickup + ")";
                itemStatuses.add(new CartItemDeliveryStatus(
                        product.getId(),
                        product.getName(),
                        product.getSellerId(),
                        pickup,
                        false,
                        null, null, null, null, false,
                        errMsg));
            }
        }

        boolean allServiceable = unserviceableCount == 0 && serviceableCount > 0;
        BigDecimal effectiveSubtotal = subtotalOverride != null && subtotalOverride.signum() >= 0
                ? subtotalOverride : computedSubtotal;
        boolean isFree = freeDeliveryThreshold.signum() > 0
                && effectiveSubtotal.compareTo(freeDeliveryThreshold) >= 0;

        BigDecimal totalShipping = BigDecimal.ZERO;
        if (!isFree && serviceableCount > 0) {
            for (BigDecimal rate : uniquePickupRates.values()) {
                totalShipping = totalShipping.add(rate);
            }
            if (totalShipping.signum() == 0) {
                totalShipping = configuredDeliveryCharge;
            }
        }

        String summaryMessage = allServiceable
                ? (latestEta != null
                        ? "All " + serviceableCount + " item(s) deliverable by " + latestEta
                        : "All " + serviceableCount + " item(s) deliverable to " + deliveryPincode)
                : unserviceableCount + " item(s) cannot be delivered to " + deliveryPincode;

        return new CartDeliveryCheckResponse(
                allServiceable,
                deliveryPincode,
                detectedCity,
                serviceableCount,
                unserviceableCount,
                totalShipping,
                isFree,
                maxDays,
                latestEta,
                allServiceable && allCod,
                deliveryProvider.name(),
                itemStatuses,
                summaryMessage
        );
    }

    public BigDecimal resolveProductWeight(Product product) {
        if (product != null && product.getWeightKg() != null && product.getWeightKg().signum() > 0) {
            return product.getWeightKg();
        }
        return defaultWeightKg;
    }

    private String resolveSellerPickupPincode(Product product, Map<Long, Optional<Seller>> sellerCache) {
        if (product == null || product.getSellerId() == null) {
            return defaultPickupPincode;
        }
        Optional<Seller> sellerOpt = sellerCache.computeIfAbsent(
                product.getSellerId(), sellerDao::findById);
        if (sellerOpt.isEmpty()) {
            return defaultPickupPincode;
        }
        Seller seller = sellerOpt.get();
        if (seller.getPickupPincode() != null) {
            String clean = seller.getPickupPincode().replaceAll("\\s+", "");
            if (INDIAN_PINCODE_PATTERN.matcher(clean).matches()) {
                return clean;
            }
        }
        String address = seller.getBusinessAddress();
        if (address != null) {
            Matcher matcher = EMBEDDED_PINCODE_PATTERN.matcher(address);
            String lastMatch = null;
            while (matcher.find()) {
                lastMatch = matcher.group(1);
            }
            if (lastMatch != null) {
                return lastMatch;
            }
        }
        return defaultPickupPincode;
    }

    private static BigDecimal resolveOrderValue(BigDecimal subtotal, Product product) {
        if (subtotal != null && subtotal.signum() >= 0) {
            return subtotal;
        }
        return product != null ? product.getEffectivePrice() : null;
    }

    private static String validatePincode(String rawPincode) {
        String cleaned = rawPincode == null ? "" : rawPincode.replaceAll("\\s+", "");
        if (!INDIAN_PINCODE_PATTERN.matcher(cleaned).matches()) {
            throw new IllegalArgumentException("Please enter a valid 6-digit Indian pincode.");
        }
        return cleaned;
    }

    private static String normalizePincode(String candidate, String fallback) {
        if (candidate != null) {
            String cleaned = candidate.trim();
            if (INDIAN_PINCODE_PATTERN.matcher(cleaned).matches()) {
                return cleaned;
            }
        }
        return fallback;
    }
}
