package com.kisanfarm.model;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Plain product model (no JPA). Maps to the 'products' table and is populated
 * via JDBC Template RowMappers in the DAO implementation.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Product {

    private Long id;
    private String sku;
    private String name;
    private String description;
    private Long categoryId;
    private String category;
    private String subcategory;
    private String specifications;
    private String brand;
    private String imageUrl;

    /** List price / MRP. */
    private BigDecimal price;

    /** Discount percentage (0-100). */
    private BigDecimal discountPercent;

    private BigDecimal rating;
    private Integer reviewCount;
    private String badge;

    /** ACTIVE | INACTIVE | OUT_OF_STOCK */
    private String status;

    // --- Inventory ---
    private Integer stockQuantity;

    // --- Festival / special offer ---
    private Boolean offerActive;
    private String offerLabel;      // e.g. "DIWALI 20% OFF"
    private BigDecimal offerPrice;  // special price during the offer

    // --- Seller ownership + per-product approval ---
    /** Owning seller id; null for admin/platform products. */
    private Long sellerId;
    /** APPROVED | PENDING | REJECTED. Admin products default APPROVED. */
    private String approvalStatus;
    private String rejectionReason;
    private String reviewedBy;
    private java.sql.Timestamp reviewedAt;
    private java.sql.Timestamp createdAt;

    // --- Media & Farmer Guide ---
    private String images;
    private String videoUrl;
    private String dosage;
    private String applicationMethod;
    private String targetCrops;
    private String usageInstructions;
    private String precautions;

    // --- Shipping Weight & Package Dimensions (for accurate courier rates) ---
    private BigDecimal weightKg;
    private BigDecimal lengthCm;
    private BigDecimal breadthCm;
    private BigDecimal heightCm;

    /**
     * Parse images JSON array (e.g. ["url1","url2"]) or fallback comma-separated string,
     * ensuring imageUrl is included.
     */
    public java.util.List<String> getImageList() {
        java.util.LinkedHashSet<String> list = new java.util.LinkedHashSet<>();
        if (imageUrl != null && !imageUrl.isBlank()) {
            list.add(imageUrl.trim());
        }
        if (images != null && !images.isBlank()) {
            String trimmed = images.trim();
            if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
                try {
                    com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
                    java.util.List<String> parsed = mapper.readValue(trimmed, new com.fasterxml.jackson.core.type.TypeReference<java.util.List<String>>() {});
                    if (parsed != null) {
                        for (String s : parsed) {
                            if (s != null && !s.isBlank()) list.add(s.trim());
                        }
                    }
                } catch (Exception ignored) {
                    String inside = trimmed.substring(1, trimmed.length() - 1);
                    for (String part : inside.split(",")) {
                        String clean = part.replace("\"", "").replace("'", "").trim();
                        if (!clean.isEmpty()) list.add(clean);
                    }
                }
            } else {
                for (String part : trimmed.split(",")) {
                    String clean = part.replace("\"", "").replace("'", "").trim();
                    if (!clean.isEmpty()) list.add(clean);
                }
            }
        }
        return new java.util.ArrayList<>(list);
    }

    /**
     * Price the buyer actually pays:
     *   - if an offer is active and has a price, use the offer price;
     *   - else apply discountPercent to the MRP;
     *   - else the MRP.
     * Backend remains the source of truth for all pricing.
     */
    public BigDecimal getEffectivePrice() {
        if (price == null) return BigDecimal.ZERO;
        if (Boolean.TRUE.equals(offerActive) && offerPrice != null && offerPrice.signum() > 0) {
            return offerPrice.setScale(2, RoundingMode.HALF_UP);
        }
        if (discountPercent != null && discountPercent.signum() > 0) {
            BigDecimal disc = price.multiply(discountPercent)
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            return price.subtract(disc).setScale(2, RoundingMode.HALF_UP);
        }
        return price.setScale(2, RoundingMode.HALF_UP);
    }

    public boolean isInStock() {
        return stockQuantity != null && stockQuantity > 0;
    }

    public boolean hasImage() {
        return imageUrl != null && !imageUrl.trim().isEmpty();
    }
}
