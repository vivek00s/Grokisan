package com.kisanfarm.daoimp;

import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.model.Product;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.List;
import java.util.Optional;

/**
 * JDBC Template implementation of {@link ProductDao}.
 * Uses parameterized queries (no string concatenation) to avoid SQL injection.
 */
@Repository
public class ProductDaoImpl implements ProductDao {

    private final JdbcTemplate jdbc;

    public ProductDaoImpl(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static final RowMapper<Product> ROW_MAPPER = (rs, rowNum) -> {
        Product p = new Product();
        p.setId(rs.getLong("id"));
        p.setSku(rs.getString("sku"));
        p.setName(rs.getString("name"));
        p.setDescription(rs.getString("description"));
        p.setCategoryId(rs.getObject("category_id", Long.class));
        p.setCategory(getStringSafe(rs, "category"));
        p.setSubcategory(getStringSafe(rs, "subcategory"));
        p.setSpecifications(getStringSafe(rs, "specifications"));
        p.setBrand(rs.getString("brand"));
        p.setImageUrl(rs.getString("image_url"));
        p.setPrice(rs.getBigDecimal("price"));
        p.setDiscountPercent(rs.getBigDecimal("discount_percent"));
        p.setRating(rs.getBigDecimal("rating"));
        p.setReviewCount(rs.getObject("review_count", Integer.class));
        p.setBadge(rs.getString("badge"));
        p.setStatus(rs.getString("status"));
        p.setStockQuantity(rs.getObject("stock_quantity", Integer.class));
        p.setOfferActive(rs.getBoolean("offer_active"));
        p.setOfferLabel(rs.getString("offer_label"));
        p.setOfferPrice(rs.getBigDecimal("offer_price"));
        p.setSellerId(rs.getObject("seller_id", Long.class));
        p.setApprovalStatus(getStringSafe(rs, "approval_status"));
        p.setRejectionReason(getStringSafe(rs, "rejection_reason"));
        p.setReviewedBy(getStringSafe(rs, "reviewed_by"));
        p.setReviewedAt(getTimestampSafe(rs, "reviewed_at"));
        p.setCreatedAt(getTimestampSafe(rs, "created_at"));
        p.setImages(getStringSafe(rs, "images"));
        p.setVideoUrl(getStringSafe(rs, "video_url"));
        p.setDosage(getStringSafe(rs, "dosage"));
        p.setApplicationMethod(getStringSafe(rs, "application_method"));
        p.setTargetCrops(getStringSafe(rs, "target_crops"));
        p.setUsageInstructions(getStringSafe(rs, "usage_instructions"));
        p.setPrecautions(getStringSafe(rs, "precautions"));
        p.setWeightKg(getBigDecimalSafe(rs, "weight_kg"));
        p.setLengthCm(getBigDecimalSafe(rs, "length_cm"));
        p.setBreadthCm(getBigDecimalSafe(rs, "breadth_cm"));
        p.setHeightCm(getBigDecimalSafe(rs, "height_cm"));
        return p;
    };

    @Override
    public List<Product> findAll() {
        return jdbc.query("SELECT * FROM products ORDER BY id DESC", ROW_MAPPER);
    }

    @Override
    public List<Product> findAllApproved() {
        return jdbc.query(
                "SELECT * FROM products WHERE UPPER(TRIM(COALESCE(approval_status, ''))) = 'APPROVED' ORDER BY id DESC",
                ROW_MAPPER);
    }

    @Override
    public Optional<Product> findApprovedById(Long id) {
        List<Product> list = jdbc.query(
                "SELECT * FROM products WHERE id = ? AND UPPER(TRIM(COALESCE(approval_status, ''))) = 'APPROVED'",
                ROW_MAPPER, id);
        return list.stream().findFirst();
    }

    @Override
    public Optional<Product> findById(Long id) {
        List<Product> list = jdbc.query("SELECT * FROM products WHERE id = ?", ROW_MAPPER, id);
        return list.stream().findFirst();
    }

    @Override
    public List<Product> findBySellerId(Long sellerId) {
        return jdbc.query("SELECT * FROM products WHERE seller_id = ? ORDER BY id DESC", ROW_MAPPER, sellerId);
    }

    @Override
    public List<java.util.Map<String, Object>> findAllWithSellerName() {
        String sql = "SELECT p.*, " +
                "       s.business_name AS seller_business_name, " +
                "       s.owner_name    AS seller_owner_name, " +
                "       s.email         AS seller_email, " +
                "       s.phone         AS seller_phone " +
                "FROM products p " +
                "LEFT JOIN sellers s ON s.id = p.seller_id " +
                "ORDER BY p.id DESC";
        return jdbc.query(sql, (rs, rowNum) -> {
            java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
            m.put("id", rs.getLong("id"));
            m.put("sku", rs.getString("sku"));
            m.put("name", rs.getString("name"));
            m.put("description", rs.getString("description"));
            m.put("specifications", rs.getString("specifications"));
            m.put("category", rs.getString("category"));
            m.put("subcategory", rs.getString("subcategory"));
            m.put("brand", rs.getString("brand"));
            m.put("imageUrl", rs.getString("image_url"));
            m.put("price", rs.getBigDecimal("price"));
            m.put("discountPercent", rs.getBigDecimal("discount_percent"));
            m.put("rating", rs.getBigDecimal("rating"));
            m.put("reviewCount", rs.getObject("review_count", Integer.class));
            m.put("status", rs.getString("status"));
            m.put("stockQuantity", rs.getObject("stock_quantity", Integer.class));
            m.put("offerActive", rs.getBoolean("offer_active"));
            m.put("offerLabel", rs.getString("offer_label"));
            m.put("offerPrice", rs.getBigDecimal("offer_price"));
            Long sellerId = rs.getObject("seller_id", Long.class);
            m.put("sellerId", sellerId);
            m.put("approvalStatus", rs.getString("approval_status"));
            m.put("rejectionReason", rs.getString("rejection_reason"));
            m.put("reviewedBy", rs.getString("reviewed_by"));
            m.put("reviewedAt", rs.getTimestamp("reviewed_at"));
            m.put("createdAt", rs.getTimestamp("created_at"));
            m.put("images", rs.getString("images"));
            m.put("videoUrl", rs.getString("video_url"));
            m.put("dosage", rs.getString("dosage"));
            m.put("applicationMethod", rs.getString("application_method"));
            m.put("targetCrops", rs.getString("target_crops"));
            m.put("usageInstructions", rs.getString("usage_instructions"));
            m.put("precautions", rs.getString("precautions"));
            m.put("weightKg", getBigDecimalSafe(rs, "weight_kg"));
            m.put("lengthCm", getBigDecimalSafe(rs, "length_cm"));
            m.put("breadthCm", getBigDecimalSafe(rs, "breadth_cm"));
            m.put("heightCm", getBigDecimalSafe(rs, "height_cm"));

            String biz = rs.getString("seller_business_name");
            String owner = rs.getString("seller_owner_name");
            String sellerName = sellerId == null ? "Platform (Admin)" : "Unknown seller";
            if (biz != null && !biz.isBlank()) {
                sellerName = biz;
            } else if (owner != null && !owner.isBlank()) {
                sellerName = owner;
            }
            m.put("sellerName", sellerName);
            m.put("sellerBusiness", biz);
            m.put("sellerOwner", owner);
            m.put("sellerEmail", rs.getString("seller_email"));
            m.put("sellerPhone", rs.getString("seller_phone"));
            return m;
        });
    }

    @Override
    public int updateApprovalStatus(Long id, String expectedStatus, String newStatus) {
        return jdbc.update(
                "UPDATE products SET approval_status = ?, reviewed_at = CURRENT_TIMESTAMP " +
                        "WHERE id = ? AND seller_id IS NOT NULL AND approval_status = ?",
                newStatus, id, expectedStatus);
    }

    @Override
    public int updateApprovalDetails(Long id, String status, String rejectionReason, String reviewedBy) {
        String sql = "UPDATE products SET approval_status = ?, rejection_reason = ?, reviewed_by = ?, " +
                "reviewed_at = CURRENT_TIMESTAMP WHERE id = ?";
        return jdbc.update(sql, status, rejectionReason, reviewedBy, id);
    }

    @Override
    public Long save(Product p) {
        String sql = "INSERT INTO products " +
                "(sku, name, description, category_id, category, subcategory, specifications, " +
                " brand, image_url, price, discount_percent, rating, review_count, badge, status, " +
                " stock_quantity, offer_active, offer_label, offer_price, seller_id, approval_status, " +
                " rejection_reason, reviewed_by, reviewed_at, images, video_url, dosage, application_method, " +
                " target_crops, usage_instructions, precautions, weight_kg, length_cm, breadth_cm, height_cm) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            ps.setString(1, p.getSku());
            ps.setString(2, p.getName());
            ps.setString(3, p.getDescription());
            ps.setObject(4, p.getCategoryId());
            ps.setString(5, p.getCategory());
            ps.setString(6, p.getSubcategory());
            ps.setString(7, p.getSpecifications());
            ps.setString(8, p.getBrand());
            ps.setString(9, p.getImageUrl());
            ps.setBigDecimal(10, p.getPrice());
            ps.setBigDecimal(11, nz(p.getDiscountPercent()));
            ps.setBigDecimal(12, p.getRating());
            ps.setObject(13, p.getReviewCount() != null ? p.getReviewCount() : 0);
            ps.setString(14, p.getBadge());
            ps.setString(15, p.getStatus() != null ? p.getStatus() : "ACTIVE");
            ps.setObject(16, p.getStockQuantity() != null ? p.getStockQuantity() : 0);
            ps.setBoolean(17, Boolean.TRUE.equals(p.getOfferActive()));
            ps.setString(18, p.getOfferLabel());
            ps.setBigDecimal(19, p.getOfferPrice());
            ps.setObject(20, p.getSellerId());
            ps.setString(21, p.getApprovalStatus() != null ? p.getApprovalStatus() : "APPROVED");
            ps.setString(22, p.getRejectionReason());
            ps.setString(23, p.getReviewedBy());
            ps.setTimestamp(24, p.getReviewedAt());
            ps.setString(25, p.getImages());
            ps.setString(26, p.getVideoUrl());
            ps.setString(27, p.getDosage());
            ps.setString(28, p.getApplicationMethod());
            ps.setString(29, p.getTargetCrops());
            ps.setString(30, p.getUsageInstructions());
            ps.setString(31, p.getPrecautions());
            ps.setBigDecimal(32, p.getWeightKg());
            ps.setBigDecimal(33, p.getLengthCm());
            ps.setBigDecimal(34, p.getBreadthCm());
            ps.setBigDecimal(35, p.getHeightCm());
            return ps;
        }, keyHolder);
        Number key = keyHolder.getKey();
        return key != null ? key.longValue() : null;
    }

    @Override
    public int update(Product p) {
        String sql = "UPDATE products SET sku=?, name=?, description=?, category_id=?, category=?, " +
                "subcategory=?, specifications=?, brand=?, image_url=?, price=?, discount_percent=?, " +
                "rating=?, review_count=?, badge=?, status=?, stock_quantity=?, offer_active=?, " +
                "offer_label=?, offer_price=?, seller_id=?, approval_status=?, rejection_reason=?, " +
                "reviewed_by=?, reviewed_at=?, images=?, video_url=?, dosage=?, application_method=?, " +
                "target_crops=?, usage_instructions=?, precautions=?, " +
                "weight_kg=?, length_cm=?, breadth_cm=?, height_cm=? WHERE id=?";
        return jdbc.update(sql,
                p.getSku(), p.getName(), p.getDescription(), p.getCategoryId(), p.getCategory(),
                p.getSubcategory(), p.getSpecifications(), p.getBrand(), p.getImageUrl(),
                p.getPrice(), nz(p.getDiscountPercent()), p.getRating(),
                p.getReviewCount() != null ? p.getReviewCount() : 0,
                p.getBadge(), p.getStatus() != null ? p.getStatus() : "ACTIVE",
                p.getStockQuantity() != null ? p.getStockQuantity() : 0,
                Boolean.TRUE.equals(p.getOfferActive()), p.getOfferLabel(), p.getOfferPrice(),
                p.getSellerId(), p.getApprovalStatus() != null ? p.getApprovalStatus() : "APPROVED",
                p.getRejectionReason(), p.getReviewedBy(), p.getReviewedAt(),
                p.getImages(), p.getVideoUrl(), p.getDosage(), p.getApplicationMethod(),
                p.getTargetCrops(), p.getUsageInstructions(), p.getPrecautions(),
                p.getWeightKg(), p.getLengthCm(), p.getBreadthCm(), p.getHeightCm(),
                p.getId());
    }

    @Override
    public int deleteById(Long id) {
        return jdbc.update("DELETE FROM products WHERE id = ?", id);
    }

    private static String getStringSafe(java.sql.ResultSet rs, String col) {
        try { return rs.getString(col); } catch (Exception e) { return null; }
    }

    private static BigDecimal getBigDecimalSafe(java.sql.ResultSet rs, String col) {
        try { return rs.getBigDecimal(col); } catch (Exception e) { return null; }
    }

    private static java.sql.Timestamp getTimestampSafe(java.sql.ResultSet rs, String col) {
        try { return rs.getTimestamp(col); } catch (Exception e) { return null; }
    }

    private static BigDecimal nz(BigDecimal v) {
        return v != null ? v : BigDecimal.ZERO;
    }
}
