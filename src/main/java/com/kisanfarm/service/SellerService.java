package com.kisanfarm.service;

import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.dao.SellerDao;
import com.kisanfarm.model.Product;
import com.kisanfarm.model.Seller;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

/**
 * Seller lifecycle + product management, with all authorization enforced here
 * (server-side), never trusting a client-supplied seller id or status.
 */
@Service
public class SellerService {

    private final SellerDao sellerDao;
    private final ProductDao productDao;
    private ShipmentService shipmentService;
    private static final SecureRandom RANDOM = new SecureRandom();

    public SellerService(SellerDao sellerDao, ProductDao productDao) {
        this.sellerDao = sellerDao;
        this.productDao = productDao;
    }

    @Autowired(required = false)
    public void setShipmentService(ShipmentService shipmentService) {
        this.shipmentService = shipmentService;
    }

    public static class SellerException extends RuntimeException {
        public SellerException(String message) { super(message); }
    }

    // ---------------- Registration ----------------

    @Transactional
    public Seller register(Seller input, String rawAadhaar, String rawPassword) {
        if (isBlank(input.getOwnerName())) throw new SellerException("Owner name is required.");
        if (isBlank(input.getUsername())) throw new SellerException("Username is required.");
        if (isBlank(rawPassword) || rawPassword.length() < 6)
            throw new SellerException("Password must be at least 6 characters.");
        if (isBlank(input.getEmail()) || !input.getEmail().contains("@"))
            throw new SellerException("A valid email is required.");
        if (isBlank(input.getPhone()) || input.getPhone().replaceAll("\\D", "").length() < 10)
            throw new SellerException("A valid phone number is required.");
        if (isBlank(input.getLicenseNumber()))
            throw new SellerException("License number is required.");
        if (isBlank(input.getGstNumber()))
            throw new SellerException("GST number is required.");

        String username = input.getUsername().trim();
        sellerDao.findByUsername(username).ifPresent(s -> {
            throw new SellerException("This username is already taken.");
        });
        sellerDao.findByEmail(input.getEmail().trim().toLowerCase()).ifPresent(s -> {
            throw new SellerException("A seller with this email already exists.");
        });

        if (rawAadhaar != null && !rawAadhaar.isBlank()) {
            String digits = rawAadhaar.replaceAll("\\D", "");
            if (digits.length() != 12) throw new SellerException("Aadhaar number must be 12 digits.");
            input.setAadhaarLast4(digits.substring(8));
            input.setAadhaarHash(sha256(digits));
        }

        // Default structured pickup fields sensibly from business info if omitted.
        if (isBlank(input.getPickupAddress())) input.setPickupAddress(input.getBusinessAddress());
        if (isBlank(input.getPickupPhone())) input.setPickupPhone(input.getPhone());
        if (!isBlank(input.getPickupPincode())) {
            String pinDigits = input.getPickupPincode().replaceAll("\\D", "");
            if (pinDigits.length() != 6) throw new SellerException("Pickup pincode must be 6 digits.");
            input.setPickupPincode(pinDigits);
        }

        input.setUsername(username);
        input.setPasswordHash(sha256(rawPassword));
        input.setEmail(input.getEmail().trim().toLowerCase());
        input.setStatus("PENDING");
        input.setVerificationStatus("UNVERIFIED");
        input.setShiprocketPickupRegistered(Boolean.FALSE);
        input.setShiprocketPickupError(null);
        input.setRejectReason(null);

        Long id = sellerDao.save(input);
        input.setId(id);
        if (isBlank(input.getPickupLocation())) {
            String nickname = "seller_" + id;
            input.setPickupLocation(nickname);
            sellerDao.updatePickupRegistration(id, nickname, false, null);
        }
        sellerDao.insertAudit(id, "REGISTER", null, "PENDING", null, username);
        return input;
    }

    // ---------------- Login ----------------

    public LoginResult login(String username, String rawPassword) {
        if (isBlank(username) || isBlank(rawPassword))
            throw new SellerException("Username and password are required.");
        Seller s = sellerDao.findByUsername(username.trim())
                .orElseThrow(() -> new SellerException("Invalid username or password."));
        if (s.getPasswordHash() == null || !constantTimeEquals(sha256(rawPassword), s.getPasswordHash())) {
            throw new SellerException("Invalid username or password.");
        }
        switch (s.getStatus()) {
            case "ACTIVE" -> { /* ok */ }
            case "PENDING" -> throw new SellerException(
                    "Your seller registration is awaiting admin approval.");
            case "DEACTIVATED" -> throw new SellerException(
                    "Your seller account has been deactivated. Please contact support.");
            case "REJECTED" -> throw new SellerException(
                    "Your seller application was not approved" +
                            (s.getRejectReason() != null ? ": " + s.getRejectReason() : "."));
            default -> throw new SellerException("Your account cannot sign in at this time.");
        }
        return new LoginResult(issueToken(s), s);
    }

    public Seller requireActive(Long sellerId) {
        Seller s = sellerDao.findById(sellerId)
                .orElseThrow(() -> new SellerException("Seller not found."));
        if (!"ACTIVE".equals(s.getStatus())) {
            throw new SellerException("Your seller account is not active.");
        }
        return s;
    }

    // ---------------- Admin lifecycle actions ----------------

    @Transactional
    public Seller approve(Long sellerId, String adminUser) {
        Seller approved = transition(sellerId, "ACTIVE", "VERIFIED", null, "APPROVE", adminUser);
        schedulePickupRegistrationAfterCommit(sellerId);
        return approved;
    }

    @Transactional
    public Seller reject(Long sellerId, String reason, String adminUser) {
        return transition(sellerId, "REJECTED", null, reason, "REJECT", adminUser);
    }

    @Transactional
    public Seller deactivate(Long sellerId, String reason, String adminUser) {
        return transition(sellerId, "DEACTIVATED", null, reason, "DEACTIVATE", adminUser);
    }

    @Transactional
    public Seller reactivate(Long sellerId, String adminUser) {
        Seller s = transition(sellerId, "ACTIVE", "VERIFIED", null, "REACTIVATE", adminUser);
        if (!Boolean.TRUE.equals(s.getShiprocketPickupRegistered())) {
            schedulePickupRegistrationAfterCommit(sellerId);
        }
        return s;
    }

    private void schedulePickupRegistrationAfterCommit(Long sellerId) {
        if (shipmentService == null) return;
        Runnable task = () -> {
            try {
                shipmentService.registerSellerPickupLocation(sellerId);
            } catch (Exception ignored) {
                // Approval must never fail if the delivery provider is unreachable.
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    task.run();
                }
            });
        } else {
            task.run();
        }
    }

    private Seller transition(Long sellerId, String newStatus, String verification,
                              String reason, String action, String adminUser) {
        Seller s = sellerDao.findById(sellerId)
                .orElseThrow(() -> new SellerException("Seller not found."));
        String old = s.getStatus();
        sellerDao.updateStatus(sellerId, newStatus, verification, reason);
        sellerDao.insertAudit(sellerId, action, old, newStatus, reason, adminUser);
        s.setStatus(newStatus);
        if (verification != null) s.setVerificationStatus(verification);
        s.setRejectReason(reason);
        return s;
    }

    public List<Seller> listByStatus(String status) {
        return sellerDao.findByStatus(status);
    }

    public List<Seller> list(String status) {
        return (isBlank(status) || "ALL".equalsIgnoreCase(status.trim()))
                ? sellerDao.findAll() : sellerDao.findByStatus(status.trim().toUpperCase());
    }

    public Map<String, Integer> counts() {
        return Map.of(
                "PENDING", sellerDao.countByStatus("PENDING"),
                "ACTIVE", sellerDao.countByStatus("ACTIVE"),
                "DEACTIVATED", sellerDao.countByStatus("DEACTIVATED"),
                "REJECTED", sellerDao.countByStatus("REJECTED"));
    }

    public List<SellerDao.AuditEntry> auditTrail(Long sellerId) {
        getById(sellerId);
        return sellerDao.findAuditBySellerId(sellerId);
    }

    @Transactional
    public Seller updateDetails(Long sellerId, Seller incoming, String adminUser) {
        Seller s = sellerDao.findById(sellerId)
                .orElseThrow(() -> new SellerException("Seller not found."));
        s.setOwnerName(incoming.getOwnerName() != null ? incoming.getOwnerName() : s.getOwnerName());
        s.setPhone(incoming.getPhone() != null ? incoming.getPhone() : s.getPhone());
        s.setAltEmail(incoming.getAltEmail());
        s.setBusinessName(incoming.getBusinessName());
        s.setBusinessAddress(incoming.getBusinessAddress());
        if (incoming.getPickupLocation() != null) s.setPickupLocation(incoming.getPickupLocation());
        if (incoming.getPickupAddress() != null) s.setPickupAddress(incoming.getPickupAddress());
        if (incoming.getPickupCity() != null) s.setPickupCity(incoming.getPickupCity());
        if (incoming.getPickupState() != null) s.setPickupState(incoming.getPickupState());
        if (incoming.getPickupPincode() != null) s.setPickupPincode(incoming.getPickupPincode());
        if (incoming.getPickupPhone() != null) s.setPickupPhone(incoming.getPickupPhone());
        s.setGstNumber(incoming.getGstNumber());
        s.setLicenseNumber(incoming.getLicenseNumber());
        if (incoming.getVerificationStatus() != null) s.setVerificationStatus(incoming.getVerificationStatus());
        sellerDao.updateDetails(s);
        sellerDao.insertAudit(sellerId, "EDIT", s.getStatus(), s.getStatus(), "Admin edited details", adminUser);
        return s;
    }

    public int countByStatus(String status) {
        return sellerDao.countByStatus(status);
    }

    public Seller getById(Long id) {
        return sellerDao.findById(id).orElseThrow(() -> new SellerException("Seller not found."));
    }

    // ---------------- Seller product management (ownership-enforced) ----------------

    public List<Product> myProducts(Long sellerId) {
        return productDao.findBySellerId(sellerId);
    }

    @Transactional
    public Product addProduct(Long sellerId, Product p) {
        requireActive(sellerId);
        validateShippingDimensionsRequired(p);
        p.setId(null);
        p.setSellerId(sellerId);
        p.setApprovalStatus("PENDING");
        p.setRejectionReason(null);
        p.setReviewedBy(null);
        p.setReviewedAt(null);
        if (p.getStatus() == null) p.setStatus("ACTIVE");
        if (isBlank(p.getSku())) p.setSku("S" + sellerId + "-" + System.currentTimeMillis());
        Long id = productDao.save(p);
        p.setId(id);
        return p;
    }

    @Transactional
    public Product updateProduct(Long sellerId, Long productId, Product incoming) {
        requireActive(sellerId);
        Product existing = ownedProduct(sellerId, productId);
        validateShippingDimensionsIfProvided(incoming);

        existing.setName(incoming.getName());
        existing.setDescription(incoming.getDescription());
        existing.setBrand(incoming.getBrand());
        existing.setImageUrl(incoming.getImageUrl());
        if (incoming.getImages() != null) existing.setImages(incoming.getImages());
        if (incoming.getVideoUrl() != null) existing.setVideoUrl(incoming.getVideoUrl());
        if (incoming.getUsageInstructions() != null) existing.setUsageInstructions(incoming.getUsageInstructions());
        if (incoming.getPrecautions() != null) existing.setPrecautions(incoming.getPrecautions());
        if (incoming.getWeightKg() != null) existing.setWeightKg(incoming.getWeightKg());
        if (incoming.getLengthCm() != null) existing.setLengthCm(incoming.getLengthCm());
        if (incoming.getBreadthCm() != null) existing.setBreadthCm(incoming.getBreadthCm());
        if (incoming.getHeightCm() != null) existing.setHeightCm(incoming.getHeightCm());
        existing.setCategoryId(incoming.getCategoryId());
        existing.setCategory(incoming.getCategory());
        existing.setSubcategory(incoming.getSubcategory());
        existing.setSpecifications(incoming.getSpecifications());
        existing.setPrice(incoming.getPrice());
        existing.setDiscountPercent(incoming.getDiscountPercent());
        existing.setStockQuantity(incoming.getStockQuantity());
        existing.setStatus(incoming.getStatus() != null ? incoming.getStatus() : existing.getStatus());
        existing.setSellerId(sellerId);
        existing.setApprovalStatus("PENDING");
        existing.setRejectionReason(null);
        existing.setReviewedBy(null);
        existing.setReviewedAt(null);
        productDao.update(existing);
        return existing;
    }

    @Transactional
    public void deleteProduct(Long sellerId, Long productId) {
        requireActive(sellerId);
        ownedProduct(sellerId, productId);
        productDao.deleteById(productId);
    }

    private void validateShippingDimensionsRequired(Product p) {
        if (!isPositive(p.getWeightKg())) {
            throw new SellerException("Product weight (in kg) is required and must be greater than 0 for shipping calculation.");
        }
        if (!isPositive(p.getLengthCm()) || !isPositive(p.getBreadthCm()) || !isPositive(p.getHeightCm())) {
            throw new SellerException("Package dimensions (length, breadth, height in cm) are required and must be greater than 0.");
        }
    }

    private void validateShippingDimensionsIfProvided(Product p) {
        if (p.getWeightKg() != null && !isPositive(p.getWeightKg())) {
            throw new SellerException("Product weight (in kg) must be greater than 0.");
        }
        if ((p.getLengthCm() != null && !isPositive(p.getLengthCm()))
                || (p.getBreadthCm() != null && !isPositive(p.getBreadthCm()))
                || (p.getHeightCm() != null && !isPositive(p.getHeightCm()))) {
            throw new SellerException("Package dimensions (cm) must be greater than 0.");
        }
    }

    private static boolean isPositive(BigDecimal v) {
        return v != null && v.signum() > 0;
    }

    private Product ownedProduct(Long sellerId, Long productId) {
        Product p = productDao.findById(productId)
                .orElseThrow(() -> new SellerException("Product not found."));
        if (p.getSellerId() == null || !p.getSellerId().equals(sellerId)) {
            throw new SellerException("You can only manage your own products.");
        }
        return p;
    }

    // ---------------- Admin product approval ----------------

    @Transactional
    public Product setProductApproval(Long productId, String approvalStatus) {
        return setProductApproval(productId, approvalStatus, null, "admin");
    }

    @Transactional
    public Product setProductApproval(Long productId, String approvalStatus, String rejectionReason, String reviewedBy) {
        if (!"APPROVED".equals(approvalStatus) && !"REJECTED".equals(approvalStatus)) {
            throw new SellerException("Product approval status must be APPROVED or REJECTED.");
        }
        Product p = productDao.findById(productId)
                .orElseThrow(() -> new SellerException("Product not found."));

        if ("APPROVED".equals(approvalStatus)) {
            if (p.getImageUrl() == null || p.getImageUrl().trim().isEmpty()) {
                throw new SellerException("Cannot approve product: A valid product image is required before approval.");
            }
        }

        if ("REJECTED".equals(approvalStatus)) {
            if (rejectionReason == null || rejectionReason.trim().isEmpty()) {
                throw new SellerException("Please provide a rejection reason so the seller can take corrective action.");
            }
        }

        String finalReason = "REJECTED".equals(approvalStatus) ? rejectionReason.trim() : null;
        if (productDao.updateApprovalDetails(productId, approvalStatus, finalReason, reviewedBy) != 1) {
            throw new SellerException("Could not save the product review. Please refresh and try again.");
        }
        p.setApprovalStatus(approvalStatus);
        p.setRejectionReason(finalReason);
        p.setReviewedBy(reviewedBy);
        p.setReviewedAt(new java.sql.Timestamp(System.currentTimeMillis()));
        return p;
    }

    // ---------------- helpers ----------------

    private String issueToken(Seller s) {
        byte[] rnd = new byte[24];
        RANDOM.nextBytes(rnd);
        String raw = "SELLER:" + s.getId() + ":" + s.getEmail() + ":"
                + Base64.getUrlEncoder().withoutPadding().encodeToString(rnd);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }

    static String sha256(String s) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("Hash failure", e);
        }
    }

    private static boolean isBlank(String s) { return s == null || s.trim().isEmpty(); }

    private static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null || a.length() != b.length()) return false;
        int r = 0;
        for (int i = 0; i < a.length(); i++) r |= a.charAt(i) ^ b.charAt(i);
        return r == 0;
    }

    public record LoginResult(String token, Seller seller) {}
}
