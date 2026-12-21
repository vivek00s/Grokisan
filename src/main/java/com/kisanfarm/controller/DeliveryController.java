package com.kisanfarm.controller;

import com.kisanfarm.service.AdminTokenGuard;
import com.kisanfarm.service.BuyerLoginStore;
import com.kisanfarm.service.DeliveryProvider;
import com.kisanfarm.service.DeliveryService;
import com.kisanfarm.service.SellerTokenGuard;
import com.kisanfarm.service.ShipmentService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Delivery serviceability, shipment tracking, and courier webhook endpoints.
 *   GET  /api/delivery/serviceability
 *   POST /api/delivery/check-cart
 *   GET  /api/orders/{orderNumber}/tracking            (buyer owner, matching ?mobile=, seller of pkg, or admin)
 *   POST /api/delivery/orders/{orderNumber}/retry-dispatch  (seller of pkg or admin)
 *   POST /api/delivery/webhook                         (verifies x-api-key header)
 */
@RestController
@RequestMapping("/api")
public class DeliveryController {

    private final DeliveryService deliveryService;
    private final ShipmentService shipmentService;
    private final BuyerLoginStore buyerLoginStore;
    private final AdminTokenGuard adminGuard;
    private final SellerTokenGuard sellerGuard;

    public DeliveryController(
            DeliveryService deliveryService,
            ShipmentService shipmentService,
            BuyerLoginStore buyerLoginStore,
            AdminTokenGuard adminGuard,
            SellerTokenGuard sellerGuard) {
        this.deliveryService = deliveryService;
        this.shipmentService = shipmentService;
        this.buyerLoginStore = buyerLoginStore;
        this.adminGuard = adminGuard;
        this.sellerGuard = sellerGuard;
    }

    public record CartCheckRequest(
            String pincode,
            List<DeliveryService.CartDeliveryItemRequest> items,
            BigDecimal subtotal,
            Boolean cod
    ) {}

    @GetMapping("/delivery/serviceability")
    public ResponseEntity<DeliveryService.DeliveryCheckResponse> checkServiceability(
            @RequestParam("pincode") String pincode,
            @RequestParam(value = "productId", required = false) Long productId,
            @RequestParam(value = "subtotal", required = false) BigDecimal subtotal,
            @RequestParam(value = "weightKg", required = false) BigDecimal weightKg,
            @RequestParam(value = "cod", defaultValue = "true") boolean cod) {
        return ResponseEntity.ok(
                deliveryService.checkServiceability(pincode, productId, subtotal, weightKg, cod)
        );
    }

    @PostMapping("/delivery/check-cart")
    public ResponseEntity<DeliveryService.CartDeliveryCheckResponse> checkCartServiceability(
            @RequestBody CartCheckRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Request body is required.");
        }
        return ResponseEntity.ok(
                deliveryService.checkCartServiceability(
                        request.pincode(),
                        request.items(),
                        request.subtotal(),
                        request.cod() == null || request.cod()
                )
        );
    }

    @GetMapping("/orders/{orderNumber}/tracking")
    public ResponseEntity<ShipmentService.OrderTrackingResponse> trackOrder(
            @PathVariable("orderNumber") String orderNumber,
            @RequestParam(value = "mobile", required = false) String mobileParam,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestHeader(value = "X-Admin-Token", required = false) String adminToken,
            @RequestHeader(value = "X-Seller-Token", required = false) String sellerToken) {

        if (adminGuard.isValid(adminToken)) {
            return ResponseEntity.ok(shipmentService.getOrderTracking(orderNumber, null));
        }

        Long sellerId = sellerGuard.sellerIdFromToken(sellerToken);
        if (sellerId != null && shipmentService.orderBelongsToSeller(orderNumber, sellerId)) {
            return ResponseEntity.ok(shipmentService.getOrderTracking(orderNumber, sellerId));
        }

        Optional<String> buyerMobile = buyerLoginStore.mobileFor(authorization);
        if (buyerMobile.isPresent() && shipmentService.orderBelongsToMobile(orderNumber, buyerMobile.get())) {
            return ResponseEntity.ok(shipmentService.getOrderTracking(orderNumber, null));
        }

        if (mobileParam != null && !mobileParam.isBlank()
                && shipmentService.orderBelongsToMobile(orderNumber, mobileParam)) {
            return ResponseEntity.ok(shipmentService.getOrderTracking(orderNumber, null));
        }

        throw new SecurityException("Please log in or provide the matching order mobile number to view tracking.");
    }

    @PostMapping("/delivery/orders/{orderNumber}/retry-dispatch")
    public ResponseEntity<ShipmentService.OrderTrackingResponse> retryDispatch(
            @PathVariable("orderNumber") String orderNumber,
            @RequestHeader(value = "X-Admin-Token", required = false) String adminToken,
            @RequestHeader(value = "X-Seller-Token", required = false) String sellerToken) {
        if (adminGuard.isValid(adminToken)) {
            return ResponseEntity.ok(shipmentService.retryDispatch(orderNumber, null));
        }
        Long sellerId = sellerGuard.sellerIdFromToken(sellerToken);
        if (sellerId != null && shipmentService.orderBelongsToSeller(orderNumber, sellerId)) {
            return ResponseEntity.ok(shipmentService.retryDispatch(orderNumber, sellerId));
        }
        throw new SecurityException("Seller or admin authorization is required to retry dispatch.");
    }

    /**
     * Courier webhook listener (URL avoids provider brand words per Shiprocket rules).
     * Verifies x-api-key header; fails closed in shiprocket mode if secret is unset.
     */
    @PostMapping("/delivery/webhook")
    public ResponseEntity<Map<String, String>> deliveryWebhook(
            @RequestHeader(value = "x-api-key", required = false) String apiKey,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody(required = false) Map<String, Object> payload) {
        String token = extractWebhookToken(apiKey, authorization);
        shipmentService.handleWebhook(token, payload);
        return ResponseEntity.ok(Map.of("status", "ok"));
    }

    private static String extractWebhookToken(String apiKey, String authorization) {
        if (apiKey != null && !apiKey.isBlank()) {
            return apiKey.trim();
        }
        if (authorization == null || authorization.isBlank()) {
            return null;
        }
        String trimmed = authorization.trim();
        if (trimmed.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return trimmed.substring(7).trim();
        }
        return trimmed;
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleBadInput(IllegalArgumentException ex) {
        HttpStatus status = ex.getMessage() != null && ex.getMessage().toLowerCase().contains("not found")
                ? HttpStatus.NOT_FOUND : HttpStatus.BAD_REQUEST;
        return ResponseEntity.status(status)
                .body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(SecurityException.class)
    public ResponseEntity<Map<String, String>> handleSecurity(SecurityException ex) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(DeliveryProvider.DeliveryServiceException.class)
    public ResponseEntity<Map<String, String>> handleProviderError(DeliveryProvider.DeliveryServiceException ex) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("message", ex.getMessage()));
    }
}
