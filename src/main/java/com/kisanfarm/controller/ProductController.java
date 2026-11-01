package com.kisanfarm.controller;

import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.model.Product;
import com.kisanfarm.service.AdminTokenGuard;
import com.kisanfarm.service.SellerService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Product API.
 *   Public (buyer):  GET /api/products, GET /api/products/{id}
 *   Admin (seller):  POST/PUT/DELETE and stock/offer updates. Guarded by the
 *                    X-Admin-Token header (issued by /api/admin/login).
 */
@RestController
@RequestMapping("/api/products")
public class ProductController {

    private final ProductDao productDao;
    private final AdminTokenGuard adminGuard;
    private final SellerService sellerService;

    public ProductController(ProductDao productDao, AdminTokenGuard adminGuard, SellerService sellerService) {
        this.productDao = productDao;
        this.adminGuard = adminGuard;
        this.sellerService = sellerService;
    }

    // ---------------- Public buyer endpoints ----------------

    @GetMapping
    public List<Product> list() {
        // Buyer catalog shows only approved products (admin products + seller
        // products an admin has approved). Pending/rejected seller products are
        // hidden from buyers.
        return productDao.findAllApproved();
    }

    @GetMapping("/{id}")
    public ResponseEntity<Product> getById(@PathVariable Long id) {
        return productDao.findApprovedById(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    // ---------------- Admin endpoints ----------------

    /** Admin product list: ALL products (any approval status) with seller name. */
    @GetMapping("/admin-list")
    public ResponseEntity<List<Map<String, Object>>> adminList(
            @RequestHeader(value = "X-Admin-Token", required = false) String token) {
        adminGuard.require(token);
        return ResponseEntity.ok(productDao.findAllWithSellerName());
    }

    @PatchMapping("/{id}/approval")
    public ResponseEntity<Map<String, Object>> reviewSellerProduct(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @PathVariable Long id, @RequestBody Map<String, String> body) {
        adminGuard.require(token);
        String approvalStatus = body.get("approvalStatus");
        approvalStatus = approvalStatus == null ? "" : approvalStatus.trim().toUpperCase(Locale.ROOT);
        if (!"APPROVED".equals(approvalStatus) && !"REJECTED".equals(approvalStatus)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Approval status must be APPROVED or REJECTED."));
        }
        String rejectionReason = body.get("rejectionReason");
        String adminUsername = adminGuard.getAdminUsername(token);
        Product updated = sellerService.setProductApproval(id, approvalStatus, rejectionReason, adminUsername);
        Map<String, Object> resp = new HashMap<>();
        resp.put("id", updated.getId());
        resp.put("approvalStatus", updated.getApprovalStatus());
        resp.put("rejectionReason", updated.getRejectionReason());
        resp.put("reviewedBy", updated.getReviewedBy());
        resp.put("reviewedAt", updated.getReviewedAt());
        resp.put("message", "Product successfully " + approvalStatus.toLowerCase(Locale.ROOT) + ".");
        return ResponseEntity.ok(resp);
    }

    @PostMapping
    public ResponseEntity<Product> create(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                          @RequestBody Product product) {
        adminGuard.require(token);
        if (product.getStatus() == null) product.setStatus("ACTIVE");
        Long id = productDao.save(product);
        product.setId(id);
        return ResponseEntity.status(HttpStatus.CREATED).body(product);
    }

    @PutMapping("/{id}")
    public ResponseEntity<Product> update(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                          @PathVariable Long id, @RequestBody Product product) {
        adminGuard.require(token);
        product.setId(id);
        Product existing = productDao.findById(id).orElse(null);
        if (existing == null) return ResponseEntity.notFound().build();
        // Product editing is not a review action; preserve the seller and review state.
        product.setSellerId(existing.getSellerId());
        product.setApprovalStatus(existing.getApprovalStatus());
        int rows = productDao.update(product);
        return rows > 0 ? ResponseEntity.ok(product) : ResponseEntity.notFound().build();
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                       @PathVariable Long id) {
        adminGuard.require(token);
        int rows = productDao.deleteById(id);
        return rows > 0 ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    /** Set absolute stock quantity for a product. */
    @PatchMapping("/{id}/stock")
    public ResponseEntity<Product> setStock(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                            @PathVariable Long id, @RequestBody Map<String, Object> body) {
        adminGuard.require(token);
        Product p = productDao.findById(id).orElse(null);
        if (p == null) return ResponseEntity.notFound().build();
        int qty = toInt(body.get("stockQuantity"));
        p.setStockQuantity(Math.max(0, qty));
        // Auto-flag status based on stock.
        p.setStatus(p.getStockQuantity() > 0 ? "ACTIVE" : "OUT_OF_STOCK");
        productDao.update(p);
        return ResponseEntity.ok(p);
    }

    /** Set or clear a festival offer on a product. */
    @PatchMapping("/{id}/offer")
    public ResponseEntity<Product> setOffer(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                            @PathVariable Long id, @RequestBody Map<String, Object> body) {
        adminGuard.require(token);
        Product p = productDao.findById(id).orElse(null);
        if (p == null) return ResponseEntity.notFound().build();

        boolean active = Boolean.TRUE.equals(body.get("offerActive"))
                || "true".equalsIgnoreCase(String.valueOf(body.get("offerActive")));
        p.setOfferActive(active);
        p.setOfferLabel(active ? String.valueOf(body.getOrDefault("offerLabel", "SPECIAL OFFER")) : null);
        Object op = body.get("offerPrice");
        p.setOfferPrice(active && op != null ? new BigDecimal(String.valueOf(op)) : null);
        productDao.update(p);
        return ResponseEntity.ok(p);
    }

    @ExceptionHandler(AdminTokenGuard.ForbiddenException.class)
    public ResponseEntity<Map<String, String>> handleForbidden(AdminTokenGuard.ForbiddenException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(SellerService.SellerException.class)
    public ResponseEntity<Map<String, String>> handleProductReviewConflict(SellerService.SellerException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", ex.getMessage()));
    }

    private static int toInt(Object o) {
        if (o == null) return 0;
        try { return Integer.parseInt(String.valueOf(o)); } catch (Exception e) { return 0; }
    }
}
