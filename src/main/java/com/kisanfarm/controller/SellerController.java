package com.kisanfarm.controller;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kisanfarm.model.Product;
import com.kisanfarm.model.Seller;
import com.kisanfarm.service.DeliveryProvider;
import com.kisanfarm.service.FileStorageService;
import com.kisanfarm.service.SellerService;
import com.kisanfarm.service.SellerTokenGuard;
import com.kisanfarm.service.ShipmentService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Seller-facing API.
 * Every product & shipment endpoint derives the seller id from the token via
 * {@link SellerTokenGuard}, never from the request body/URL.
 */
@RestController
@RequestMapping("/api/seller")
public class SellerController {

    private final SellerService sellerService;
    private final SellerTokenGuard sellerGuard;
    private final FileStorageService fileStorage;
    private final ObjectMapper objectMapper;
    private final ShipmentService shipmentService;

    public SellerController(SellerService sellerService, SellerTokenGuard sellerGuard,
                            FileStorageService fileStorage, ObjectMapper objectMapper,
                            ShipmentService shipmentService) {
        this.sellerService = sellerService;
        this.sellerGuard = sellerGuard;
        this.fileStorage = fileStorage;
        this.objectMapper = objectMapper;
        this.shipmentService = shipmentService;
    }

    // ---------------- Registration + login ----------------

    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(@RequestBody Map<String, Object> body) {
        Seller s = new Seller();
        s.setOwnerName(str(body.get("ownerName")));
        s.setUsername(str(body.get("username")));
        s.setEmail(str(body.get("email")));
        s.setPhone(str(body.get("phone")));
        s.setAltEmail(str(body.get("altEmail")));
        s.setBusinessName(str(body.get("businessName")));
        s.setBusinessAddress(str(body.get("businessAddress")));
        s.setPickupAddress(str(body.get("pickupAddress")));
        s.setPickupCity(str(body.get("pickupCity")));
        s.setPickupState(str(body.get("pickupState")));
        s.setPickupPincode(str(body.get("pickupPincode")));
        s.setPickupPhone(str(body.get("pickupPhone")));
        s.setGstNumber(str(body.get("gstNumber")));
        s.setLicenseNumber(str(body.get("licenseNumber")));
        s.setAadhaarDocUrl(str(body.get("aadhaarDocUrl")));
        s.setGstDocUrl(str(body.get("gstDocUrl")));
        s.setLicenseDocUrl(str(body.get("licenseDocUrl")));
        s.setCatalogueDocUrl(str(body.get("catalogueDocUrl")));
        s.setPriceListDocUrl(str(body.get("priceListDocUrl")));
        String rawAadhaar = str(body.get("aadhaarNumber"));
        String rawPassword = str(body.get("password"));
        String confirm = str(body.get("confirmPassword"));
        if (rawPassword == null || !rawPassword.equals(confirm)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("message", "Passwords do not match."));
        }

        Seller created = sellerService.register(s, rawAadhaar, rawPassword);
        Map<String, Object> resp = new HashMap<>();
        resp.put("id", created.getId());
        resp.put("status", created.getStatus());
        resp.put("message", "Your seller registration has been submitted successfully. " +
                "Your application is pending admin approval. You will be able to access your " +
                "seller dashboard once your account is approved.");
        return ResponseEntity.status(HttpStatus.CREATED).body(resp);
    }

    @PostMapping("/upload-document")
    public ResponseEntity<Map<String, Object>> uploadDocument(
            @RequestParam("document") org.springframework.web.multipart.MultipartFile file) {
        String path = fileStorage.store(file, "seller-docs");
        return ResponseEntity.ok(Map.of("status", 1, "url", path, "message", "Success: file uploaded."));
    }

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(@RequestBody Map<String, String> body) {
        SellerService.LoginResult r = sellerService.login(body.get("username"), body.get("password"));
        Map<String, Object> resp = new HashMap<>();
        resp.put("token", r.token());
        resp.put("seller", publicSeller(r.seller()));
        return ResponseEntity.ok(resp);
    }

    @GetMapping("/me")
    public ResponseEntity<Map<String, Object>> me(@RequestHeader(value = "X-Seller-Token", required = false) String token) {
        Long sellerId = sellerGuard.requireSellerId(token);
        Seller s = sellerService.getById(sellerId);
        return ResponseEntity.ok(publicSeller(s));
    }

    // ---------------- Dashboard ----------------

    @GetMapping("/dashboard")
    public ResponseEntity<Map<String, Object>> dashboard(@RequestHeader(value = "X-Seller-Token", required = false) String token) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.requireActive(sellerId);
        List<Product> products = sellerService.myProducts(sellerId);

        long total = products.size();
        long active = products.stream().filter(p -> "APPROVED".equals(p.getApprovalStatus()) && "ACTIVE".equals(p.getStatus()) && p.isInStock()).count();
        long outOfStock = products.stream().filter(p -> !p.isInStock()).count();
        long pendingApproval = products.stream().filter(p -> "PENDING".equals(p.getApprovalStatus())).count();
        long rejectedCount = products.stream().filter(p -> "REJECTED".equals(p.getApprovalStatus())).count();

        List<Map<String, Object>> recent = new ArrayList<>();
        products.stream().limit(5).forEach(p -> recent.add(productMap(p)));

        Map<String, Object> resp = new HashMap<>();
        resp.put("totalProducts", total);
        resp.put("liveProducts", active);
        resp.put("activeProducts", active);
        resp.put("outOfStockProducts", outOfStock);
        resp.put("pendingApprovals", pendingApproval);
        resp.put("pendingProducts", pendingApproval);
        resp.put("rejectedProducts", rejectedCount);
        resp.put("recentProducts", recent);
        return ResponseEntity.ok(resp);
    }

    // ---------------- Product management (ownership from token) ----------------

    @GetMapping("/products")
    public List<Map<String, Object>> myProducts(@RequestHeader(value = "X-Seller-Token", required = false) String token) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.requireActive(sellerId);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Product p : sellerService.myProducts(sellerId)) out.add(productMap(p));
        return out;
    }

    @PostMapping("/products")
    public ResponseEntity<Map<String, Object>> addProduct(@RequestHeader(value = "X-Seller-Token", required = false) String token,
                                                          @RequestBody Map<String, Object> body) {
        Long sellerId = sellerGuard.requireSellerId(token);
        Product p = fromBody(body);
        Product saved = sellerService.addProduct(sellerId, p);
        return ResponseEntity.status(HttpStatus.CREATED).body(productMap(saved));
    }

    @PutMapping("/products/{id}")
    public ResponseEntity<Map<String, Object>> updateProduct(@RequestHeader(value = "X-Seller-Token", required = false) String token,
                                                             @PathVariable Long id, @RequestBody Map<String, Object> body) {
        Long sellerId = sellerGuard.requireSellerId(token);
        Product p = fromBody(body);
        Product saved = sellerService.updateProduct(sellerId, id, p);
        return ResponseEntity.ok(productMap(saved));
    }

    @DeleteMapping("/products/{id}")
    public ResponseEntity<Void> deleteProduct(@RequestHeader(value = "X-Seller-Token", required = false) String token,
                                              @PathVariable Long id) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.deleteProduct(sellerId, id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/products/upload-image")
    public ResponseEntity<Map<String, Object>> uploadProductImage(
            @RequestHeader(value = "X-Seller-Token", required = false) String token,
            @RequestParam("image") org.springframework.web.multipart.MultipartFile file) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.requireActive(sellerId);
        String path = fileStorage.storeProductImage(file);
        return ResponseEntity.ok(Map.of("status", 1, "url", path, "message", "Product image uploaded successfully."));
    }

    // ---------------- Shipment & fulfillment management (ownership from token) ----------------

    @GetMapping("/shipments")
    public ResponseEntity<List<ShipmentService.ShipmentSummaryView>> myShipments(
            @RequestHeader(value = "X-Seller-Token", required = false) String token) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.requireActive(sellerId);
        return ResponseEntity.ok(shipmentService.listSellerShipments(sellerId));
    }

    @PostMapping("/shipments/{packageNumber}/retry-dispatch")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> retryShipment(
            @RequestHeader(value = "X-Seller-Token", required = false) String token,
            @PathVariable String packageNumber) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.requireActive(sellerId);
        return ResponseEntity.ok(shipmentService.retryDispatchForPackage(packageNumber, sellerId));
    }

    @PostMapping("/shipments/{packageNumber}/pickup")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> schedulePickup(
            @RequestHeader(value = "X-Seller-Token", required = false) String token,
            @PathVariable String packageNumber) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.requireActive(sellerId);
        return ResponseEntity.ok(shipmentService.schedulePickup(packageNumber, sellerId));
    }

    @PostMapping("/shipments/{packageNumber}/label")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> generateLabel(
            @RequestHeader(value = "X-Seller-Token", required = false) String token,
            @PathVariable String packageNumber) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.requireActive(sellerId);
        return ResponseEntity.ok(shipmentService.generateLabel(packageNumber, sellerId));
    }

    @PostMapping("/shipments/{packageNumber}/manifest")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> generateManifest(
            @RequestHeader(value = "X-Seller-Token", required = false) String token,
            @PathVariable String packageNumber) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.requireActive(sellerId);
        return ResponseEntity.ok(shipmentService.generateManifest(packageNumber, sellerId));
    }

    @PostMapping("/shipments/{packageNumber}/invoice")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> generateInvoice(
            @RequestHeader(value = "X-Seller-Token", required = false) String token,
            @PathVariable String packageNumber) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.requireActive(sellerId);
        return ResponseEntity.ok(shipmentService.generateInvoice(packageNumber, sellerId));
    }

    @PostMapping("/shipments/{packageNumber}/cancel")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> cancelShipment(
            @RequestHeader(value = "X-Seller-Token", required = false) String token,
            @PathVariable String packageNumber,
            @RequestBody(required = false) Map<String, String> body) {
        Long sellerId = sellerGuard.requireSellerId(token);
        sellerService.requireActive(sellerId);
        String reason = body != null ? body.get("reason") : null;
        return ResponseEntity.ok(shipmentService.cancelShipment(packageNumber, reason, sellerId));
    }

    // ---------------- error mapping ----------------

    @ExceptionHandler(SellerTokenGuard.ForbiddenException.class)
    public ResponseEntity<Map<String, String>> handleForbidden(SellerTokenGuard.ForbiddenException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(SecurityException.class)
    public ResponseEntity<Map<String, String>> handleSecurity(SecurityException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(SellerService.SellerException.class)
    public ResponseEntity<Map<String, String>> handleSeller(SellerService.SellerException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleBadArg(IllegalArgumentException ex) {
        HttpStatus status = ex.getMessage() != null && ex.getMessage().toLowerCase().contains("not found")
                ? HttpStatus.NOT_FOUND : HttpStatus.BAD_REQUEST;
        return ResponseEntity.status(status).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(DeliveryProvider.DeliveryServiceException.class)
    public ResponseEntity<Map<String, String>> handleDelivery(DeliveryProvider.DeliveryServiceException ex) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(FileStorageService.UploadException.class)
    public ResponseEntity<Map<String, Object>> handleUpload(FileStorageService.UploadException ex) {
        return ResponseEntity.badRequest().body(Map.of("status", 0, "message", ex.getMessage()));
    }

    // ---------------- mapping helpers ----------------

    private Product fromBody(Map<String, Object> b) {
        Product p = new Product();
        p.setName(str(b.get("name")));
        p.setDescription(str(b.get("description")));
        p.setBrand(str(b.get("brand")));
        p.setImageUrl(str(b.get("imageUrl")));
        if (b.get("images") instanceof List<?> images) {
            if (images.stream().anyMatch(image -> !(image instanceof String))) {
                throw new SellerService.SellerException("Product photos must be image URLs.");
            }
            try {
                p.setImages(objectMapper.writeValueAsString(images));
            } catch (JsonProcessingException e) {
                throw new SellerService.SellerException("Could not save product photos.");
            }
            if (!p.hasImage()) {
                p.getImageList().stream().findFirst().ifPresent(p::setImageUrl);
            }
        }
        p.setSku(str(b.get("sku")));
        if (b.get("categoryId") != null) p.setCategoryId(toLong(b.get("categoryId")));
        p.setCategory(str(b.get("category")));
        p.setSubcategory(str(b.get("subcategory")));
        p.setSpecifications(str(b.get("specifications")));
        p.setVideoUrl(str(b.get("videoUrl")));
        p.setUsageInstructions(str(b.get("usageInstructions")));
        p.setPrecautions(str(b.get("precautions")));
        p.setWeightKg(toBigDecimal(b.get("weightKg")));
        p.setLengthCm(toBigDecimal(b.get("lengthCm")));
        p.setBreadthCm(toBigDecimal(b.get("breadthCm")));
        p.setHeightCm(toBigDecimal(b.get("heightCm")));
        if (b.get("price") != null) p.setPrice(toBigDecimal(b.get("price")));
        if (b.get("discountPercent") != null) p.setDiscountPercent(toBigDecimal(b.get("discountPercent")));
        if (b.get("stockQuantity") != null) p.setStockQuantity(toInt(b.get("stockQuantity")));
        p.setStatus(str(b.get("status")));
        return p;
    }

    private static Map<String, Object> productMap(Product p) {
        Map<String, Object> m = new HashMap<>();
        m.put("id", p.getId());
        m.put("sku", p.getSku());
        m.put("name", p.getName());
        m.put("description", p.getDescription());
        m.put("brand", p.getBrand());
        m.put("imageUrl", p.getImageUrl());
        m.put("imageList", p.getImageList());
        m.put("categoryId", p.getCategoryId());
        m.put("price", p.getPrice());
        m.put("discountPercent", p.getDiscountPercent());
        m.put("effectivePrice", p.getEffectivePrice());
        m.put("stockQuantity", p.getStockQuantity());
        m.put("status", p.getStatus());
        m.put("approvalStatus", p.getApprovalStatus());
        m.put("category", p.getCategory());
        m.put("subcategory", p.getSubcategory());
        m.put("specifications", p.getSpecifications());
        m.put("videoUrl", p.getVideoUrl());
        m.put("usageInstructions", p.getUsageInstructions());
        m.put("precautions", p.getPrecautions());
        m.put("weightKg", p.getWeightKg());
        m.put("lengthCm", p.getLengthCm());
        m.put("breadthCm", p.getBreadthCm());
        m.put("heightCm", p.getHeightCm());
        m.put("hasImage", p.hasImage());
        m.put("rejectionReason", p.getRejectionReason());
        m.put("reviewedBy", p.getReviewedBy());
        m.put("reviewedAt", p.getReviewedAt());
        m.put("createdAt", p.getCreatedAt());
        return m;
    }

    private static Map<String, Object> publicSeller(Seller s) {
        Map<String, Object> m = new HashMap<>();
        m.put("id", s.getId());
        m.put("ownerName", s.getOwnerName());
        m.put("username", s.getUsername());
        m.put("email", s.getEmail());
        m.put("phone", s.getPhone());
        m.put("businessName", s.getBusinessName());
        m.put("businessAddress", s.getBusinessAddress());
        m.put("pickupLocation", s.getPickupLocation());
        m.put("pickupAddress", s.getPickupAddress());
        m.put("pickupCity", s.getPickupCity());
        m.put("pickupState", s.getPickupState());
        m.put("pickupPincode", s.getPickupPincode());
        m.put("pickupPhone", s.getPickupPhone());
        m.put("shiprocketPickupRegistered", Boolean.TRUE.equals(s.getShiprocketPickupRegistered()));
        m.put("shiprocketPickupError", s.getShiprocketPickupError());
        m.put("status", s.getStatus());
        m.put("verificationStatus", s.getVerificationStatus());
        m.put("catalogueDocUrl", s.getCatalogueDocUrl());
        m.put("priceListDocUrl", s.getPriceListDocUrl());
        m.put("licenseDocUrl", s.getLicenseDocUrl());
        return m;
    }

    private static String str(Object o) { return o == null ? null : String.valueOf(o); }
    private static int toInt(Object o) { try { return Integer.parseInt(String.valueOf(o)); } catch (Exception e) { return 0; } }
    private static Long toLong(Object o) { try { return Long.parseLong(String.valueOf(o)); } catch (Exception e) { return null; } }
    private static BigDecimal toBigDecimal(Object o) {
        if (o == null) return null;
        String s = String.valueOf(o).trim();
        if (s.isEmpty()) return null;
        try { return new BigDecimal(s); } catch (Exception e) { return null; }
    }
}
