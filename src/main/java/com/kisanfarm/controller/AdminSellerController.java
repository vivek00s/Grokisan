package com.kisanfarm.controller;

import com.kisanfarm.model.Seller;
import com.kisanfarm.service.AdminTokenGuard;
import com.kisanfarm.service.DeliveryProvider;
import com.kisanfarm.service.SellerService;
import com.kisanfarm.service.ShipmentService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Admin operations on seller accounts and applications.
 * All endpoints require the {@code X-Admin-Token} header.
 */
@RestController
@RequestMapping("/api/admin/sellers")
public class AdminSellerController {

    private final SellerService sellerService;
    private final AdminTokenGuard adminGuard;
    private final ShipmentService shipmentService;

    public AdminSellerController(SellerService sellerService, AdminTokenGuard adminGuard,
                                 ShipmentService shipmentService) {
        this.sellerService = sellerService;
        this.adminGuard = adminGuard;
        this.shipmentService = shipmentService;
    }

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> list(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                                          @RequestParam(value = "status", required = false) String status) {
        adminGuard.require(token);
        List<Seller> list = sellerService.list(status);
        List<Map<String, Object>> out = list.stream().map(AdminSellerController::rowSeller).toList();
        return ResponseEntity.ok(out);
    }

    @GetMapping("/counts")
    public ResponseEntity<Map<String, Integer>> counts(@RequestHeader(value = "X-Admin-Token", required = false) String token) {
        adminGuard.require(token);
        return ResponseEntity.ok(sellerService.counts());
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> detail(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                                      @PathVariable Long id) {
        adminGuard.require(token);
        return ResponseEntity.ok(detailSeller(sellerService.getById(id)));
    }

    @PostMapping("/{id}/approve")
    public ResponseEntity<Map<String, Object>> approve(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                                       @PathVariable Long id) {
        adminGuard.require(token);
        return ResponseEntity.ok(rowSeller(sellerService.approve(id, adminUser(token))));
    }

    @PostMapping("/{id}/register-pickup")
    public ResponseEntity<Map<String, Object>> registerPickup(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @PathVariable Long id) {
        adminGuard.require(token);
        DeliveryProvider.PickupLocationResult res = shipmentService.registerSellerPickupLocation(id);
        Map<String, Object> out = new HashMap<>(detailSeller(sellerService.getById(id)));
        out.put("pickupRegistered", res.registered());
        out.put("pickupMessage", res.message());
        return ResponseEntity.ok(out);
    }

    @PostMapping("/{id}/reject")
    public ResponseEntity<Map<String, Object>> reject(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                                      @PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        adminGuard.require(token);
        String reason = body != null ? body.get("reason") : null;
        return ResponseEntity.ok(rowSeller(sellerService.reject(id, reason, adminUser(token))));
    }

    @PostMapping("/{id}/deactivate")
    public ResponseEntity<Map<String, Object>> deactivate(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                                          @PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        adminGuard.require(token);
        String reason = body != null ? body.get("reason") : null;
        return ResponseEntity.ok(rowSeller(sellerService.deactivate(id, reason, adminUser(token))));
    }

    @PostMapping("/{id}/reactivate")
    public ResponseEntity<Map<String, Object>> reactivate(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                                          @PathVariable Long id) {
        adminGuard.require(token);
        return ResponseEntity.ok(rowSeller(sellerService.reactivate(id, adminUser(token))));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> update(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                                      @PathVariable Long id, @RequestBody Map<String, String> body) {
        adminGuard.require(token);
        Seller incoming = new Seller();
        incoming.setOwnerName(body.get("ownerName"));
        incoming.setPhone(body.get("phone"));
        incoming.setAltEmail(body.get("altEmail"));
        incoming.setBusinessName(body.get("businessName"));
        incoming.setBusinessAddress(body.get("businessAddress"));
        incoming.setPickupLocation(body.get("pickupLocation"));
        incoming.setPickupAddress(body.get("pickupAddress"));
        incoming.setPickupCity(body.get("pickupCity"));
        incoming.setPickupState(body.get("pickupState"));
        incoming.setPickupPincode(body.get("pickupPincode"));
        incoming.setPickupPhone(body.get("pickupPhone"));
        incoming.setGstNumber(body.get("gstNumber"));
        incoming.setLicenseNumber(body.get("licenseNumber"));
        incoming.setVerificationStatus(body.get("verificationStatus"));
        return ResponseEntity.ok(detailSeller(sellerService.updateDetails(id, incoming, adminUser(token))));
    }

    @GetMapping("/{id}/audit")
    public ResponseEntity<List<com.kisanfarm.dao.SellerDao.AuditEntry>> audit(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @PathVariable Long id) {
        adminGuard.require(token);
        return ResponseEntity.ok(sellerService.auditTrail(id));
    }

    @ExceptionHandler(AdminTokenGuard.ForbiddenException.class)
    public ResponseEntity<Map<String, String>> handleForbidden(AdminTokenGuard.ForbiddenException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(SellerService.SellerException.class)
    public ResponseEntity<Map<String, String>> handleSeller(SellerService.SellerException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleBadArg(IllegalArgumentException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", ex.getMessage()));
    }

    // ---------------- helpers ----------------

    private static String adminUser(String token) {
        try {
            String raw = new String(java.util.Base64.getUrlDecoder().decode(token), java.nio.charset.StandardCharsets.UTF_8);
            String[] p = raw.split(":");
            return p.length >= 3 ? p[2] : "admin";
        } catch (Exception e) {
            return "admin";
        }
    }

    private static Map<String, Object> rowSeller(Seller s) {
        Map<String, Object> m = new HashMap<>();
        m.put("id", s.getId());
        m.put("ownerName", s.getOwnerName());
        m.put("businessName", s.getBusinessName());
        m.put("email", s.getEmail());
        m.put("phone", s.getPhone());
        m.put("gstNumber", s.getGstNumber());
        m.put("pickupLocation", s.getPickupLocation());
        m.put("pickupPincode", s.getPickupPincode());
        m.put("shiprocketPickupRegistered", Boolean.TRUE.equals(s.getShiprocketPickupRegistered()));
        m.put("shiprocketPickupError", s.getShiprocketPickupError());
        m.put("status", s.getStatus());
        m.put("verificationStatus", s.getVerificationStatus());
        m.put("rejectReason", s.getRejectReason());
        m.put("createdAt", s.getCreatedAt() != null ? s.getCreatedAt().toString() : null);
        return m;
    }

    private static Map<String, Object> detailSeller(Seller s) {
        Map<String, Object> m = rowSeller(s);
        m.put("altEmail", s.getAltEmail());
        m.put("businessAddress", s.getBusinessAddress());
        m.put("pickupAddress", s.getPickupAddress());
        m.put("pickupCity", s.getPickupCity());
        m.put("pickupState", s.getPickupState());
        m.put("pickupPhone", s.getPickupPhone());
        m.put("licenseNumber", s.getLicenseNumber());
        m.put("aadhaarLast4", s.getAadhaarLast4());
        m.put("aadhaarDocUrl", s.getAadhaarDocUrl());
        m.put("gstDocUrl", s.getGstDocUrl());
        m.put("licenseDocUrl", s.getLicenseDocUrl());
        m.put("catalogueDocUrl", s.getCatalogueDocUrl());
        m.put("priceListDocUrl", s.getPriceListDocUrl());
        return m;
    }
}
